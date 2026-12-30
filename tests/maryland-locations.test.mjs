import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
async function load(path){
 const source=fs.readFileSync(new URL(path,import.meta.url),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}
const {marylandCommunities,marylandCounties,marylandRegions,communityForCity,matchesMarylandLocation,validCoordinates,validateLocationRouteInput}=await load('../supabase/functions/server/maryland-locations.ts');
const {dispatchPhone}=await load('../src/lib/dispatch-phone.ts');
const locationsUi=fs.readFileSync(new URL('../src/MarylandLocations.tsx',import.meta.url),'utf8');
test('directory covers 24 jurisdictions and five regions with unique valid community centers',()=>{
 assert.equal(marylandCounties.length,24);assert.ok(marylandCounties.includes('Baltimore City'));
 assert.equal(new Set(marylandCommunities.map(c=>c.city)).size,45);
 assert.equal(new Set(marylandCommunities.map(c=>c.region)).size,marylandRegions.length);
 for(const c of marylandCommunities)assert.ok(validCoordinates(c));
});
test('state suffixes and case normalize without excluding unknown live towns from unfiltered views',()=>{
 assert.equal(communityForCity(' BOWIE, Maryland, USA ').city,'Bowie');
 assert.ok(matchesMarylandLocation('Small live town','All regions','All counties','All locations'));
 assert.ok(matchesMarylandLocation('Bowie, MD','Capital Region',"Prince George's",'Bowie'));
 assert.equal(matchesMarylandLocation('Bowie','Eastern Shore','All counties','All locations'),false);
});
const good={origin:{lat:39,lng:-77},destinationCity:'Bowie',consent:true};
test('route requests copy only consented coordinates and one supported destination',()=>{
 assert.deepEqual(validateLocationRouteInput({...good,destinationCity:'BOWIE, MD'}),good);
 assert.equal(validateLocationRouteInput({origin:good.origin,placeId:'ChIJabcdefghijk',consent:true}).placeId,'ChIJabcdefghijk');
});
test('route requests reject missing consent, PHI, invalid coordinates and ambiguous destinations',()=>{
 for(const bad of [null,[],{...good,consent:false},{...good,patient:'private'},{...good,origin:{...good.origin,name:'private'}},{...good,origin:{lat:NaN,lng:1}},{...good,origin:{lat:91,lng:0}},{...good,placeId:'ChIJabcdefghijk'},{...good,destinationCity:'Washington DC'},{...good,destinationCity:undefined},{...good,placeId:'https://example.com'}])assert.throws(()=>validateLocationRouteInput(bad));
 assert.equal(validCoordinates({lat:'39',lng:-77}),false);
});
test('agency dialer accepts formatted US phones but rejects injected schemes and incomplete numbers',()=>{
 for(const value of ['(301) 555-0123','+1 301-555-0123','301.555.0123'])assert.equal(dispatchPhone(value),'+13015550123');
 for(const value of ['tel:+13015550123','javascript:alert(1)','911','123',null,'+44 20 7946 0123','3015550123;123'])assert.equal(dispatchPhone(value),null);
});
test('mobile location controls use compact progressive disclosure and a staged trip planner',()=>{
 assert.match(locationsUi,/<details className="group mb-4/);
 assert.match(locationsUi,/Location filters/);
 assert.match(locationsUi,/Statewide results/);
 assert.match(locationsUi,/Maps & travel/);
 assert.match(locationsUi,/Plan a Maryland trip/);
 assert.match(locationsUi,/Start from my location/);
 assert.match(locationsUi,/Estimate drive time/);
});
