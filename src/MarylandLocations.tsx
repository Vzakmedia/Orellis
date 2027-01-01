import { useEffect, useId, useRef, useState } from 'react';
import { AppIcon } from './AppIcon';
import { loadGoogleMaps } from './lib/google-maps';
import { BrowserLink } from './website/PublicWebsiteLink';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import { communityForCity, marylandBounds, marylandCommunities, marylandCounties, marylandRegions, validCoordinates, type Coordinates } from '../supabase/functions/server/maryland-locations';

const buttonBase='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-2 disabled:cursor-not-allowed';
const button=`${buttonBase} border-slate-300 bg-white text-navy enabled:hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-700`;
const estimateButton=`${buttonBase} border-navy bg-navy text-white enabled:hover:bg-[#173451] disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-700`;
const field='min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-2';
type Filter={region:string;county:string;city:string};
export function MarylandLocationFilters({value,onChange,extraCities=[]}:{value:Filter;onChange:(v:Filter)=>void;extraCities?:string[]}){
 const available=marylandCommunities.filter(c=>(value.region==='All regions'||c.region===value.region)&&(value.county==='All counties'||c.county===value.county));
 const counties=marylandCounties.filter(c=>value.region==='All regions'||marylandCommunities.some(p=>p.county===c&&p.region===value.region));
 const cities=[...new Set([...available.map(c=>c.city),...extraCities.filter(c=>c&&!communityForCity(c)&&value.region==='All regions'&&value.county==='All counties')])].sort();
 const active=[value.region!=='All regions',value.county!=='All counties',value.city!=='All locations'].filter(Boolean).length;
 const summary=value.city!=='All locations'?value.city:value.county!=='All counties'?value.county:value.region!=='All regions'?value.region:'All Maryland';
 return <details className="group mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/40">
  <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#946e14] [&::-webkit-details-marker]:hidden">
   <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f8f1dd] text-[#795b0c]"><AppIcon name="pin" className="!h-5 !w-5"/></span>
   <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Location filters</span><span className="mt-0.5 block truncate text-xs text-slate-600">{summary}{active?` · ${active} filter${active===1?'':'s'} active`:' · Statewide results'}</span></span>
   <span className="rounded-lg bg-slate-100 p-2 transition-transform group-open:rotate-180"><AppIcon name="chevron" className="!h-4 !w-4"/></span>
  </summary>
  <div className="grid min-w-0 gap-3 border-t border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-3">
   <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-[.08em] text-slate-600">Region<select className={field} value={value.region} onChange={e=>onChange({region:e.target.value,county:'All counties',city:'All locations'})}><option>All regions</option>{marylandRegions.map(r=><option key={r}>{r}</option>)}</select></label>
   <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-[.08em] text-slate-600">County / Baltimore City<select className={field} value={value.county} onChange={e=>onChange({...value,county:e.target.value,city:'All locations'})}><option>All counties</option>{counties.map(c=><option key={c}>{c}</option>)}</select></label>
   <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-[.08em] text-slate-600">Community<select aria-label="Filter shift location" className={field} value={value.city} onChange={e=>onChange({...value,city:e.target.value})}><option>All locations</option>{cities.map(c=><option key={c}>{c}</option>)}</select></label>
   {active>0&&<button type="button" className={`${button} sm:col-span-3 sm:justify-self-start`} onClick={()=>onChange({region:'All regions',county:'All counties',city:'All locations'})}>Clear location filters</button>}
  </div>
 </details>;
}
type Selection={name:string;point:Coordinates;placeId?:string;city?:string};
type DeviceLocation=Coordinates&{accuracy:number;at:number};
type Route={meters:number;seconds:number;granularity:string;estimatedAt:string};
type Suggestion={placePrediction:{text:{toString:()=>string};toPlace:()=>any}};
export function MarylandLocations({demo=false,accessToken,selectedCity,onCitySelect}:{demo?:boolean;accessToken?:string;selectedCity?:string;onCitySelect?:(city:string)=>void}){
 const id=useId(),mapNode=useRef<HTMLDivElement>(null),map=useRef<any>(null),marker=useRef<any>(null),sdk=useRef<any>(null),places=useRef<any>(null),sessionToken=useRef<any>(null);
 const [enabled,setEnabled]=useState(false),[loading,setLoading]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [community,setCommunity]=useState(()=>communityForCity(selectedCity||'')?.city||'Baltimore'),[selection,setSelection]=useState<Selection|null>(null);
 const [search,setSearch]=useState(''),[suggestions,setSuggestions]=useState<Suggestion[]>([]),[active,setActive]=useState(-1),[searching,setSearching]=useState(false);
 const [position,setPosition]=useState<DeviceLocation|null>(null),[locating,setLocating]=useState(false),[consent,setConsent]=useState(false),[routing,setRouting]=useState(false),[route,setRoute]=useState<Route|null>(null);
 const generation=useRef(0),lookup=useRef(0),alive=useRef(true),request=useRef<AbortController|null>(null),locateGeneration=useRef(0);
 const destination:Selection=selection||(()=>{const c=communityForCity(community)!;return {name:`${c.city}, Maryland — community center`,point:{lat:c.lat,lng:c.lng},city:c.city};})();
 const currentDestination=useRef(destination);currentDestination.current=destination;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;++lookup.current;++locateGeneration.current;request.current?.abort();};},[]);
 useEffect(()=>{const found=communityForCity(selectedCity||'');if(found){setCommunity(found.city);setSelection(null);}},[selectedCity]);
 useEffect(()=>{request.current?.abort();++generation.current;setRouting(false);setRoute(null);setConsent(false);},[destination.name,position,accessToken]);
 useEffect(()=>{
  if(!enabled)return;
  let valid=true;setLoading(true);setError('');
  const failed=()=>{if(valid){setReady(false);setError('Google Maps authorization failed. The location directory remains available; contact Orellis for map access.');}};
  window.addEventListener('orellis-google-maps-error',failed);
  void loadGoogleMaps().then(async maps=>{
   const [mapsLibrary,markerLibrary,placesLibrary]=await Promise.all([maps.importLibrary('maps'),maps.importLibrary('marker'),maps.importLibrary('places')]);
   if(!valid||!mapNode.current)return;
   sdk.current={...mapsLibrary,...markerLibrary};
   places.current=placesLibrary;sessionToken.current=new placesLibrary.AutocompleteSessionToken();
   map.current=new mapsLibrary.Map(mapNode.current,{center:{lat:39.1,lng:-77},zoom:7,mapId:'DEMO_MAP_ID',mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'cooperative'});
   map.current.fitBounds(marylandBounds,20);
   marker.current=new markerLibrary.AdvancedMarkerElement({map:map.current,position:currentDestination.current.point,title:currentDestination.current.name});
   setReady(true);
  }).catch(()=>{if(valid)setError('Google Maps could not load. Check your connection, browser key restrictions, and enabled APIs. You can still select Maryland communities below.');}).finally(()=>{if(valid)setLoading(false);});
  return()=>{valid=false;window.removeEventListener('orellis-google-maps-error',failed);if(marker.current)marker.current.map=null;marker.current=null;map.current=null;};
 },[enabled]);
 useEffect(()=>{if(!ready||!map.current||!marker.current)return;marker.current.position=destination.point;marker.current.title=destination.name;if(selection||selectedCity){map.current.panTo(destination.point);map.current.setZoom(selection?14:10);}else map.current.fitBounds(marylandBounds,20);},[ready,destination.name,selection,selectedCity]);
 useEffect(()=>{
  const version=++lookup.current;setSuggestions([]);setActive(-1);
  if(!ready||search.trim().length<3){setSearching(false);return;}
  const timer=setTimeout(()=>{
   setSearching(true);
   void places.current.AutocompleteSuggestion.fetchAutocompleteSuggestions({input:search.trim(),sessionToken:sessionToken.current,includedRegionCodes:['us'],locationRestriction:marylandBounds}).then((result:{suggestions:Suggestion[]})=>{
    if(alive.current&&version===lookup.current)setSuggestions(result.suggestions.filter(s=>s.placePrediction).slice(0,5));
   }).catch(()=>{if(alive.current&&version===lookup.current)setError('Address search is unavailable. Select a Maryland community instead.');}).finally(()=>{if(alive.current&&version===lookup.current)setSearching(false);});
  },400);
  return()=>clearTimeout(timer);
 },[search,ready]);
 async function chooseSuggestion(suggestion:Suggestion){
  const version=++lookup.current;setSuggestions([]);setSearching(true);setError('');
  try{
   const place=suggestion.placePrediction.toPlace();
   await place.fetchFields({fields:['id','location','formattedAddress','addressComponents']});
   if(!alive.current||version!==lookup.current)return;
   const state=place.addressComponents?.find((a:{types:string[]})=>a.types.includes('administrative_area_level_1'))?.shortText;
   const country=place.addressComponents?.find((a:{types:string[]})=>a.types.includes('country'))?.shortText;
   const point={lat:place.location?.lat(),lng:place.location?.lng()};
   if(state!=='MD'||country!=='US'||!validCoordinates(point))throw new Error('Please choose an address in Maryland. Nearby states are not service destinations.');
   setSelection({name:place.formattedAddress||'Selected Maryland place',point,placeId:place.id});
   setSearch('');setNotice('Maryland place selected for this map only. No address or business record was saved.');
   sessionToken.current=new places.current.AutocompleteSessionToken();
  }catch(cause){if(alive.current&&version===lookup.current)setError(cause instanceof Error?cause.message:'This place could not be validated.');}
  finally{if(alive.current)setSearching(false);}
 }
 function clearLocation(){
  ++locateGeneration.current;request.current?.abort();++generation.current;setLocating(false);setRouting(false);setPosition(null);setRoute(null);setConsent(false);setNotice('Device coordinates and travel estimate cleared from this view.');setError('');
 }
 function locate(){
  if(!navigator.geolocation){setError('Device location is not supported by this browser. You can still browse Maryland locations.');return;}
  const version=++locateGeneration.current;setLocating(true);setError('');setRoute(null);
  navigator.geolocation.getCurrentPosition(result=>{
   if(!alive.current||version!==locateGeneration.current)return;
   setPosition({lat:result.coords.latitude,lng:result.coords.longitude,accuracy:result.coords.accuracy,at:result.timestamp});setLocating(false);
   setNotice('One-time device location acquired. It is held in this view only, not saved as an EVV record.');
  },failure=>{if(alive.current&&version===locateGeneration.current){setLocating(false);setError(failure.code===1?'Location permission was denied. You can enable it in browser settings or continue without GPS.':'A reliable device location could not be obtained. Try again outdoors or continue without GPS.');}},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
 }
 async function estimate(){
  if(!position||!consent||demo||!accessToken||routing)return;
  if(Date.now()-position.at>300000){setError('Your location is over five minutes old. Request a fresh device location first.');return;}
  const version=++generation.current,abort=new AbortController();request.current?.abort();request.current=abort;setRouting(true);setError('');setRoute(null);
  const timeout=setTimeout(()=>abort.abort(),25000);
  try{
   const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/location-route`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${accessToken}`,apikey:publicAnonKey},body:JSON.stringify({origin:{lat:position.lat,lng:position.lng},...(destination.placeId?{placeId:destination.placeId}:{destinationCity:destination.city}),consent:true}),signal:abort.signal});
   const data=await response.json().catch(()=>null);
   if(!response.ok)throw new Error(data?.error||'Travel estimates are unavailable. The location server may need deployment.');
   if(!Number.isFinite(data.meters)||!Number.isFinite(data.seconds))throw new Error('The travel service returned an invalid estimate.');
   if(alive.current&&version===generation.current)setRoute(data);
  }catch(cause){if(alive.current&&version===generation.current)setError(cause instanceof Error&&cause.name!=='AbortError'?cause.message:'Travel estimation timed out. Please retry.');}
  finally{clearTimeout(timeout);if(alive.current&&version===generation.current)setRouting(false);}
 }
 return <details className="group my-4 overflow-hidden rounded-2xl border border-slate-200 bg-white text-navy shadow-sm shadow-slate-200/40">
  <summary className="flex min-h-[72px] cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#946e14] [&::-webkit-details-marker]:hidden">
   <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy text-[#e5c876]"><AppIcon name="pin" className="!h-5 !w-5"/></span>
   <span className="min-w-0 flex-1"><span className="block font-serif text-base font-semibold">Maps & travel</span><span className="mt-1 block truncate text-xs text-slate-600">{enabled&&ready?'Google map ready':enabled?'Map setup needs attention':'Optional trip planning'} · {destination.city||community}</span></span>
   <span className="rounded-lg bg-slate-100 p-2 transition-transform group-open:rotate-180"><AppIcon name="chevron" className="!h-4 !w-4"/></span>
  </summary>
  <div className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
   <div className="rounded-xl bg-[#fcf9ef] p-4"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#795b0c]">Plan a Maryland trip</p><p className="mt-2 text-sm leading-6 text-slate-600">Choose a community or search Google after enabling the map. Planning locations never change a shift or service address.</p></div>
   {selectedCity&&!communityForCity(selectedCity)&&<p className="text-sm leading-7 text-amber-950">“{selectedCity}” is not in the community directory. The planner below is separate from this record; no service location has been inferred or changed.</p>}
   <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-[.08em] text-slate-600">Destination community<select className={field} value={community} onChange={e=>{setCommunity(e.target.value);setSelection(null);setError('');onCitySelect?.(e.target.value);}}>{marylandCommunities.slice().sort((a,b)=>a.city.localeCompare(b.city)).map(c=><option key={c.city} value={c.city}>{c.city} · {c.county}</option>)}</select></label>
   <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6"><span className="block text-xs font-semibold uppercase tracking-[.08em] text-slate-500">Destination</span><strong className="mt-1 block">{destination.name}</strong>{!selection&&<span className="mt-1 block text-slate-600">Community center reference—not an exact service location.</span>}</p>
   {!enabled?<section className="space-y-3 rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-4"><div className="flex items-start gap-3"><span className="rounded-lg bg-white p-2 text-[#795b0c]"><AppIcon name="pin" className="!h-4 !w-4"/></span><div><p className="text-sm font-semibold">Google map is off</p><p className="mt-1 text-sm leading-6 text-slate-600">Turn it on to view the destination and search Maryland addresses. Standard browser data and search text are sent to Google.</p></div></div><button type="button" className={`${button} w-full sm:w-auto`} onClick={()=>setEnabled(true)}>Enable map & address search</button><BrowserLink className="inline-flex min-h-11 items-center text-sm underline" href="https://policies.google.com/privacy">Review Google privacy policy</BrowserLink></section>:<>
    {loading&&<p role="status" className="text-sm text-slate-600">Loading Google Maps…</p>}
    <div ref={mapNode} aria-label="Google map of the selected Maryland community or place" className={`h-56 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-72 ${error&&!ready?'hidden':''}`}/>
    {!ready&&!loading&&<p className="text-sm text-slate-600">The map is unavailable. The community directory and device location remain usable.</p>}
    {ready&&<div className="relative rounded-xl border border-slate-200 p-3"><label htmlFor={`${id}-search`} className="mb-2 block text-sm font-semibold">Search another Maryland destination</label><input id={`${id}-search`} type="search" maxLength={200} autoComplete="off" value={search} placeholder="Hospital, business, or street address" className={field} role="combobox" aria-autocomplete="list" aria-expanded={suggestions.length>0} aria-controls={`${id}-suggestions`} aria-activedescendant={active>=0?`${id}-suggestion-${active}`:undefined} onChange={e=>{setSearch(e.target.value);setError('');}} onKeyDown={e=>{
     if(e.key==='Escape'){++lookup.current;setSuggestions([]);setActive(-1);}
     else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&suggestions.length){e.preventDefault();setActive(i=>(i+(e.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length);}
     else if(e.key==='Enter'&&active>=0&&suggestions[active]){e.preventDefault();void chooseSuggestion(suggestions[active]);}
    }}/>{searching&&<p role="status" className="mt-2 text-sm text-slate-600">Checking Google Places…</p>}<ul id={`${id}-suggestions`} role="listbox" aria-label="Maryland place suggestions" className={suggestions.length?'mt-2 overflow-hidden rounded-xl border border-slate-300':'hidden'}>{suggestions.map((s,index)=><li key={index} id={`${id}-suggestion-${index}`} role="option" aria-selected={active===index} onMouseDown={e=>e.preventDefault()}><button type="button" tabIndex={-1} className={`min-h-12 w-full px-4 py-3 text-left text-sm leading-6 ${active===index?'bg-slate-100':''}`} onClick={()=>void chooseSuggestion(s)}>{s.placePrediction.text.toString()}</button></li>)}</ul><p className="mt-2 text-sm text-slate-600">Powered by Google · Only places validated as Maryland are accepted.</p></div>}
    <button type="button" className={`${button} w-full sm:w-auto`} onClick={()=>{setEnabled(false);setReady(false);setSuggestions([]);setSearch('');setSelection(null);clearLocation();}}>Turn off map & clear trip data</button>
   </>}
   <div className="space-y-3 rounded-xl border border-slate-200 p-4"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100"><AppIcon name="EVV" className="!h-4 !w-4"/></span><div><h3 className="text-sm font-semibold">Start from my location</h3><p className="text-xs text-slate-600">One-time browser location only</p></div></div><p className="text-sm leading-6 text-slate-600">Used only for this travel estimate. It does not perform EVV clock-in or background tracking.</p><div className="grid gap-2 sm:flex"><button type="button" className={button} disabled={locating} onClick={locate}>{locating?'Requesting location…':'Use my current location'}</button>{(position||locating)&&<button type="button" className={button} onClick={clearLocation}>Clear location</button>}</div>
    {position&&<p role="status" className="text-sm leading-7 text-slate-600">Location acquired {new Date(position.at).toLocaleTimeString()} · Reported accuracy ±{Math.round(position.accuracy)} m. Browser coordinates are not verified presence.</p>}
    {demo?<p className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-950">Demo mode: community browsing and opt-in Google maps are available. Live route requests are disabled; no sample distances are presented as real travel estimates.</p>:!accessToken?<p className="text-sm leading-7 text-slate-600">Sign in with an authorized account to request Google travel estimates.</p>:<>
     <label className="flex min-h-11 items-start gap-3 text-sm leading-7"><input className="mt-1.5 h-5 w-5 shrink-0 accent-navy" type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>I authorize sending my one-time device coordinates and selected destination to Orellis’s route service and Google for this travel estimate.</span></label>
     <button type="button" className={`${estimateButton} w-full sm:w-auto`} disabled={!position||!consent||routing} onClick={()=>void estimate()}>{routing?'Requesting Google estimate…':'Estimate drive time'}</button>
    </>}
    {route&&<section role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950"><h3 className="font-serif text-xl font-bold">{(route.meters/1609.344).toFixed(1)} miles · About {Math.ceil(route.seconds/60)} min</h3><p className="mt-2 text-sm leading-7">Google Routes estimate to {route.granularity}, retrieved {new Date(route.estimatedAt).toLocaleTimeString()}. Traffic and actual arrival may differ; not a dispatch commitment.</p></section>}
   </div>
   {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-7 text-red-900">{error}</p>}
   {notice&&<p role="status" className="text-sm leading-7 text-slate-600">{notice}</p>}
   <p className="text-sm leading-7 text-slate-600">Location tools do not alter any client, facility, profile, or visit record. <BrowserLink className="inline-flex min-h-11 items-center rounded-lg underline" href="https://maps.google.com/help/terms_maps/">Google Maps terms</BrowserLink></p>
  </div>
 </details>;
}
