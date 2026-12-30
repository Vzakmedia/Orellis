import { Hono } from 'npm:hono';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { communityForCity, validateLocationRouteInput, validCoordinates } from './maryland-locations.ts';

export const locations = new Hono();
// Per-instance abuse protection, not a replacement for Google project quotas.
const limits=new Map<string,{until:number;count:number}>();
type GoogleAddressComponent={longText?:string;shortText?:string;types?:string[]};
type GooglePlace={formattedAddress?:string;location?:{latitude?:number;longitude?:number};addressComponents?:GoogleAddressComponent[]};
function component(place:GooglePlace,type:string,short=false){
 return place.addressComponents?.find(item=>item.types?.includes(type))?.[short?'shortText':'longText']?.trim()||'';
}
function structuredAddress(place:GooglePlace){
 const number=component(place,'street_number'),route=component(place,'route'),unit=component(place,'subpremise');
 const city=component(place,'locality')||component(place,'postal_town')||component(place,'sublocality_level_1');
 const state=component(place,'administrative_area_level_1',true),postalCode=component(place,'postal_code'),country=component(place,'country',true);
 const address=`${number} ${route}`.trim()+(unit?` #${unit}`:'');
 if(!number||!route||!city||state!=='MD'||country!=='US'||!/^\d{5}(?:-\d{4})?$/.test(postalCode))return null;
 return {address,city,state,postal_code:postalCode,formattedAddress:place.formattedAddress||`${address}, ${city}, ${state} ${postalCode}`};
}
locations.post('/location-route',async c=>{
 c.header('Cache-Control','no-store');
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),key=Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY');
 if(!url||!anon||!key)return c.json({error:'Travel estimates are not configured on the server yet.'},503);
 const token=c.req.header('Authorization')?.replace(/^Bearer\s+/i,'')||'';
 if(!token)return c.json({error:'Sign in to request a travel estimate.'},401);
 const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
 const auth=await client.auth.getUser(token);
 if(auth.error||!auth.data.user?.email_confirmed_at)return c.json({error:'A confirmed, signed-in account is required.'},401);
 const mfa=await client.rpc('orellis_mfa_satisfied');
 if(mfa.error||mfa.data!==true)return c.json({error:'Complete account security verification before requesting routes.'},403);
 // RLS-scoped queries; no service-role bypass or clinical record export.
 const profile=await client.from('profiles').select('id').eq('auth_user_id',auth.data.user.id).eq('access_status','ACTIVE').maybeSingle();
 if(!profile.data){
  const member=await client.from('agency_memberships').select('organization_id').eq('user_id',auth.data.user.id).limit(1);
  if(member.error||!member.data?.length)return c.json({error:'An active care account or agency membership is required.'},403);
 }
 for(const [id,bucket]of limits)if(bucket.until<Date.now())limits.delete(id);
 const user=auth.data.user.id,bucket=limits.get(user)||{until:Date.now()+60000,count:0};
 if(bucket.count>=8)return c.json({error:'Too many route requests. Wait a minute and try again.'},429);
 if(limits.size>=10000&&!limits.has(user))return c.json({error:'Travel estimates are busy. Try again shortly.'},503);
 bucket.count++;limits.set(user,bucket);
 let input;
 try{const raw=await c.req.text();if(raw.length>2048)return c.json({error:'Route request is too large.'},413);input=validateLocationRouteInput(JSON.parse(raw));}
 catch{return c.json({error:'Choose a valid Maryland destination and consent to sharing your location for this estimate.'},400);}
 try{
  let destination;
  if(input.destinationCity){const city=communityForCity(input.destinationCity)!;destination={lat:city.lat,lng:city.lng};}
  else{
   const response=await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(input.placeId!)}`,{headers:{'X-Goog-Api-Key':key,'X-Goog-FieldMask':'location,addressComponents'},signal:AbortSignal.timeout(12000)});
   if(!response.ok)return c.json({error:'Google address validation is unavailable. Check API configuration or choose a community.'},502);
   const place=await response.json();
   const state=place.addressComponents?.find((a:{types:string[]})=>a.types.includes('administrative_area_level_1'))?.shortText;
   const country=place.addressComponents?.find((a:{types:string[]})=>a.types.includes('country'))?.shortText;
   destination={lat:place.location?.latitude,lng:place.location?.longitude};
   if(state!=='MD'||country!=='US'||!validCoordinates(destination))return c.json({error:'This destination is not a verified Maryland place.'},400);
  }
  const response=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':'routes.distanceMeters,routes.duration'},body:JSON.stringify({
   origin:{location:{latLng:{latitude:input.origin.lat,longitude:input.origin.lng}}},
   destination:{location:{latLng:{latitude:destination.lat,longitude:destination.lng}}},
   travelMode:'DRIVE',routingPreference:'TRAFFIC_AWARE',computeAlternativeRoutes:false,units:'IMPERIAL',
  }),signal:AbortSignal.timeout(15000)});
  if(!response.ok)return c.json({error:'Google travel estimates are unavailable. Confirm Routes API access, billing, and quota.'},502);
  const result=await response.json(),route=result.routes?.[0],seconds=Number(String(route?.duration||'').replace(/s$/,''));
  if(!Number.isFinite(route?.distanceMeters)||route.distanceMeters<0||!Number.isFinite(seconds)||seconds<=0)return c.json({error:'No driving route was returned for this destination.'},422);
  return c.json({meters:route.distanceMeters,seconds,granularity:input.destinationCity?'community center':'selected place',estimatedAt:new Date().toISOString(),source:'Google Routes'});
 }catch{return c.json({error:'Travel estimation timed out or could not connect. Try again later.'},502);}
});

locations.post('/admin-address-suggestions',async c=>{
 c.header('Cache-Control','private, max-age=30');
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),key=Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY');
 if(!url||!anon||!key)return c.json({error:'Google address suggestions are not configured.'},503);
 const token=c.req.header('Authorization')?.replace(/^Bearer\s+/i,'')||'';
 if(!token)return c.json({error:'Sign in as an administrator to search service addresses.'},401);
 const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
 const auth=await client.auth.getUser(token);
 if(auth.error||!auth.data.user?.email_confirmed_at)return c.json({error:'A confirmed administrator session is required.'},401);
 const authorized=await client.rpc('orellis_has_admin_permission',{requested_capability:'operations.manage'});
 if(authorized.error||authorized.data!==true)return c.json({error:'Operations Administrator authorization with MFA is required.'},403);
 let input:{input:string;sessionToken:string};
 try{const raw=await c.req.text();if(raw.length>1000)throw new Error();input=JSON.parse(raw);}
 catch{return c.json({error:'Enter a valid Maryland street address.'},400);}
 const query=String(input.input||'').trim(),sessionToken=String(input.sessionToken||'');
 if(query.length<3||query.length>300||!/^[0-9a-f-]{36}$/i.test(sessionToken))return c.json({error:'Enter at least three address characters.'},400);
 try{
  const response=await fetch('https://places.googleapis.com/v1/places:autocomplete',{method:'POST',headers:{
   'Content-Type':'application/json','X-Goog-Api-Key':key,
   'X-Goog-FieldMask':'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text',
  },body:JSON.stringify({input:query,includedRegionCodes:['us'],includedPrimaryTypes:['street_address','premise','subpremise'],locationRestriction:{rectangle:{low:{latitude:37.88,longitude:-79.49},high:{latitude:39.73,longitude:-75.04}}},sessionToken,languageCode:'en',regionCode:'US'}),signal:AbortSignal.timeout(8000)});
  if(!response.ok)return c.json({error:'Google address suggestions are temporarily unavailable.'},502);
  const suggestions=(await response.json()).suggestions||[];
  return c.json({suggestions:suggestions.slice(0,6).flatMap((entry:{placePrediction?:{placeId?:string;text?:{text?:string};structuredFormat?:{mainText?:{text?:string};secondaryText?:{text?:string}}}})=>{
   const prediction=entry.placePrediction,placeId=prediction?.placeId,label=prediction?.text?.text;
   return placeId&&label?[{placeId,label,main:prediction?.structuredFormat?.mainText?.text||label,secondary:prediction?.structuredFormat?.secondaryText?.text||'Maryland'}]:[];
  })});
 }catch{return c.json({error:'Google address suggestions timed out. Continue typing or try again.'},502);}
});

locations.post('/admin-address-details',async c=>{
 c.header('Cache-Control','no-store');
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),key=Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY');
 if(!url||!anon||!key)return c.json({error:'Google address details are not configured.'},503);
 const token=c.req.header('Authorization')?.replace(/^Bearer\s+/i,'')||'';
 if(!token)return c.json({error:'Sign in as an administrator to confirm service addresses.'},401);
 const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
 const auth=await client.auth.getUser(token);
 if(auth.error||!auth.data.user?.email_confirmed_at)return c.json({error:'A confirmed administrator session is required.'},401);
 const authorized=await client.rpc('orellis_has_admin_permission',{requested_capability:'operations.manage'});
 if(authorized.error||authorized.data!==true)return c.json({error:'Operations Administrator authorization with MFA is required.'},403);
 let input:{placeId:string;sessionToken:string};
 try{const raw=await c.req.text();if(raw.length>1000)throw new Error();input=JSON.parse(raw);}
 catch{return c.json({error:'Choose a valid Google address suggestion.'},400);}
 const placeId=String(input.placeId||''),sessionToken=String(input.sessionToken||'');
 if(!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)||!/^[0-9a-f-]{36}$/i.test(sessionToken))return c.json({error:'Choose a valid Google address suggestion.'},400);
 try{
  const response=await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}`,{headers:{'X-Goog-Api-Key':key,'X-Goog-FieldMask':'id,formattedAddress,addressComponents'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return c.json({error:'Google could not confirm that address. Check Places API access, billing, and quota.'},502);
  const address=structuredAddress(await response.json());
  if(!address)return c.json({error:'Choose a complete Maryland street address with city and ZIP code.'},422);
  return c.json({address});
 }catch{return c.json({error:'Address confirmation timed out. Choose the suggestion again.'},502);}
});

locations.post('/admin-service-location',async c=>{
 c.header('Cache-Control','no-store');
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),key=Deno.env.get('GOOGLE_MAPS_SERVER_API_KEY');
 if(!url||!anon||!key)return c.json({error:'Address verification is not configured on the server yet.'},503);
 const token=c.req.header('Authorization')?.replace(/^Bearer\s+/i,'')||'';
 if(!token)return c.json({error:'Sign in as an administrator to save a service location.'},401);
 const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
 const auth=await client.auth.getUser(token);
 if(auth.error||!auth.data.user?.email_confirmed_at)return c.json({error:'A confirmed administrator session is required.'},401);
 const authorized=await client.rpc('orellis_has_admin_permission',{requested_capability:'operations.manage'});
 if(authorized.error||authorized.data!==true)return c.json({error:'Operations Administrator authorization with MFA is required.'},403);
 let input:{entity:'clients'|'facilities';target:string|null;expectedVersion:string|null;placeId?:string|null;payload:Record<string,unknown>};
 try{
  const raw=await c.req.text();if(new TextEncoder().encode(raw).length>20000)return c.json({error:'Service location request is too large.'},413);
  input=JSON.parse(raw);
  if(!input||!['clients','facilities'].includes(input.entity)||!input.payload||typeof input.payload!=='object'||Array.isArray(input.payload))throw new Error();
 }catch{return c.json({error:'A valid client or facility record is required.'},400);}
 const address=String(input.payload.address||'').trim(),city=String(input.payload.city||'').trim(),state=String(input.payload.state||'').trim().toUpperCase(),postalCode=String(input.payload.postal_code||'').trim();
 if(address.length<5||address.length>300||city.length<2||city.length>100||state!=='MD'||!/^\d{5}(?:-\d{4})?$/.test(postalCode))return c.json({error:'Confirm a complete Maryland street address, city, state, and ZIP code.'},400);
 try{
  const requestedId=String(input.placeId||''),selectedId=/^[A-Za-z0-9_-]{10,300}$/.test(requestedId)?requestedId:'';
  const placesResponse=selectedId
   ?await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(selectedId)}`,{headers:{'X-Goog-Api-Key':key,'X-Goog-FieldMask':'id,formattedAddress,location,addressComponents'},signal:AbortSignal.timeout(12000)})
   :await fetch('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{
    'Content-Type':'application/json','X-Goog-Api-Key':key,
    'X-Goog-FieldMask':'places.id,places.formattedAddress,places.location,places.addressComponents',
   },body:JSON.stringify({textQuery:`${address}, ${city}, ${state} ${postalCode}, USA`,pageSize:5,languageCode:'en',regionCode:'US'}),signal:AbortSignal.timeout(12000)});
  if(!placesResponse.ok)return c.json({error:'Google address verification is unavailable. Confirm Places API access, billing, and quota.'},502);
  const placeResult=await placesResponse.json(),places=selectedId?[placeResult]:placeResult.places||[];
  const place=places.find((candidate:{addressComponents?:{types:string[];shortText:string}[];location?:{latitude:number;longitude:number}})=>{
   const state=candidate.addressComponents?.find(a=>a.types.includes('administrative_area_level_1'))?.shortText;
   const country=candidate.addressComponents?.find(a=>a.types.includes('country'))?.shortText;
   return state==='MD'&&country==='US'&&validCoordinates({lat:candidate.location?.latitude,lng:candidate.location?.longitude});
  });
  const verified=place&&structuredAddress(place);
  if(!place||!verified)return c.json({error:'Google could not verify this as a complete Maryland street address. Check the street, city, state, and ZIP code.'},422);
  const payload={...input.payload,address:verified.address,city:verified.city,state:verified.state,postal_code:verified.postal_code,service_latitude:place.location.latitude,service_longitude:place.location.longitude,geofence_radius_m:91};
  const saved=input.entity==='clients'
   ?await client.rpc('orellis_admin_save_client_v2',{target:input.target||null,payload,expected_version:input.expectedVersion||null})
   :await client.rpc('orellis_admin_save_facility_v2',{target:input.target||null,payload,expected_version:input.expectedVersion||null});
  if(saved.error){
   const missing=['PGRST202','42883','42703'].includes(saved.error.code);
   const setup=missing
    ?input.entity==='clients'
     ?'The client service-location schema is incomplete. Apply the latest live client care-plan SQL before saving this address.'
     :'The facility service-location schema is incomplete. Apply the latest live facility service-location SQL before saving this address.'
    :saved.error.message||'The service location could not be saved.';
   return c.json({error:setup},missing?503:409);
  }
  return c.json({id:saved.data,verifiedAddress:verified.formattedAddress,address:verified,radiusFeet:300});
 }catch{return c.json({error:'Address verification timed out or could not connect. Try again later.'},502);}
});
