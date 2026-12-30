// Public community centers, never client addresses. Shared with the browser.
export const marylandRegions = ['Western Maryland','Capital Region','Central Maryland','Southern Maryland','Eastern Shore'] as const;
export type MarylandRegion = typeof marylandRegions[number];
export type MarylandCommunity = { city: string; county: string; region: MarylandRegion; lat: number; lng: number };
const entries: [string,string,MarylandRegion,number,number][] = [
 ['Oakland','Garrett','Western Maryland',39.4079,-79.4067],
 ['Cumberland','Allegany','Western Maryland',39.6529,-78.7625],
 ['Frostburg','Allegany','Western Maryland',39.6581,-78.9284],
 ['Hagerstown','Washington','Western Maryland',39.6418,-77.72],
 ['Frederick','Frederick','Capital Region',39.4143,-77.4105],
 ['Rockville','Montgomery','Capital Region',39.084,-77.1528],
 ['Bethesda','Montgomery','Capital Region',38.9847,-77.0947],
 ['Silver Spring','Montgomery','Capital Region',38.9907,-77.0261],
 ['Gaithersburg','Montgomery','Capital Region',39.1434,-77.2014],
 ['Germantown','Montgomery','Capital Region',39.1732,-77.2717],
 ['Bowie',"Prince George's",'Capital Region',38.9428,-76.7303],
 ['Largo',"Prince George's",'Capital Region',38.8976,-76.8302],
 ['Lanham',"Prince George's",'Capital Region',38.967,-76.8619],
 ['College Park',"Prince George's",'Capital Region',38.9807,-76.9369],
 ['Hyattsville',"Prince George's",'Capital Region',38.9559,-76.9455],
 ['Upper Marlboro',"Prince George's",'Capital Region',38.8159,-76.7497],
 ['Annapolis','Anne Arundel','Central Maryland',38.9784,-76.4922],
 ['Crofton','Anne Arundel','Central Maryland',39.0018,-76.6875],
 ['Odenton','Anne Arundel','Central Maryland',39.084,-76.7002],
 ['Glen Burnie','Anne Arundel','Central Maryland',39.1626,-76.6247],
 ['Severna Park','Anne Arundel','Central Maryland',39.0704,-76.5452],
 ['Baltimore','Baltimore City','Central Maryland',39.2904,-76.6122],
 ['Towson','Baltimore County','Central Maryland',39.4015,-76.6019],
 ['Catonsville','Baltimore County','Central Maryland',39.2721,-76.7319],
 ['Owings Mills','Baltimore County','Central Maryland',39.4195,-76.7803],
 ['Westminster','Carroll','Central Maryland',39.5754,-76.9958],
 ['Bel Air','Harford','Central Maryland',39.5359,-76.3483],
 ['Columbia','Howard','Central Maryland',39.2037,-76.861],
 ['Ellicott City','Howard','Central Maryland',39.2673,-76.7983],
 ['Prince Frederick','Calvert','Southern Maryland',38.5404,-76.5844],
 ['Waldorf','Charles','Southern Maryland',38.6246,-76.9391],
 ['La Plata','Charles','Southern Maryland',38.5293,-76.9753],
 ['Leonardtown',"St. Mary's",'Southern Maryland',38.2912,-76.6358],
 ['Lexington Park',"St. Mary's",'Southern Maryland',38.2668,-76.4538],
 ['Denton','Caroline','Eastern Shore',38.8846,-75.8272],
 ['Elkton','Cecil','Eastern Shore',39.6068,-75.8333],
 ['Cambridge','Dorchester','Eastern Shore',38.5632,-76.0788],
 ['Chestertown','Kent','Eastern Shore',39.209,-76.0666],
 ['Centreville',"Queen Anne's",'Eastern Shore',39.0418,-76.0663],
 ['Stevensville',"Queen Anne's",'Eastern Shore',38.9807,-76.3144],
 ['Princess Anne','Somerset','Eastern Shore',38.2029,-75.6924],
 ['Easton','Talbot','Eastern Shore',38.7743,-76.0763],
 ['Salisbury','Wicomico','Eastern Shore',38.3607,-75.5994],
 ['Snow Hill','Worcester','Eastern Shore',38.1771,-75.3927],
 ['Ocean City','Worcester','Eastern Shore',38.3365,-75.0849],
];
export const marylandCommunities: MarylandCommunity[] = entries.map(([city,county,region,lat,lng])=>({city,county,region,lat,lng}));
export const marylandCounties = [...new Set(marylandCommunities.map(c=>c.county))].sort();
export const marylandBounds = {north:39.73,south:37.88,west:-79.49,east:-75.04};
export const normalizeMarylandCity = (city:string)=>city.trim().replace(/,\s*(MD|Maryland)(,\s*(USA|US))?$/i,'').toLowerCase();
export function communityForCity(city:string){return marylandCommunities.find(c=>normalizeMarylandCity(c.city)===normalizeMarylandCity(city));}
export function matchesMarylandLocation(city:string,region:string,county:string,selectedCity:string){
 const community=communityForCity(city);
 return (region==='All regions'||community?.region===region)&&(county==='All counties'||community?.county===county)&&(selectedCity==='All locations'||normalizeMarylandCity(city)===normalizeMarylandCity(selectedCity));
}
export type Coordinates = {lat:number;lng:number};
export function validCoordinates(value:unknown):value is Coordinates {
 if(!value||typeof value!=='object')return false;
 const p=value as Coordinates;
 return typeof p.lat==='number'&&typeof p.lng==='number'&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
}
export type LocationRouteInput={origin:Coordinates;destinationCity?:string;placeId?:string;consent:true};
export function validateLocationRouteInput(value:unknown):LocationRouteInput {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid route request.');
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(k=>!['origin','destinationCity','placeId','consent'].includes(k))||input.consent!==true||!validCoordinates(input.origin))throw new Error('Explicit consent and valid coordinates are required.');
 if(Object.keys(input.origin).some(k=>!['lat','lng'].includes(k)))throw new Error('Only coordinates may be sent.');
 const city=typeof input.destinationCity==='string'?communityForCity(input.destinationCity):undefined;
 const place=typeof input.placeId==='string'&&/^[A-Za-z0-9_-]{10,256}$/.test(input.placeId);
 if((!city&&!place)||(city&&place)||('destinationCity' in input&&!city)||('placeId' in input&&!place))throw new Error('Select one Maryland community or supported Google place.');
 return {origin:{lat:input.origin.lat,lng:input.origin.lng},...(city?{destinationCity:city.city}:{placeId:input.placeId as string}),consent:true};
}
