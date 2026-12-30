import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const ui=readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const server=readFileSync(new URL('../supabase/functions/server/locations.ts',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261228000000_automatic_service_location.sql',import.meta.url),'utf8');
const structuredMigration=readFileSync(new URL('../supabase/migrations/20261229000000_structured_service_addresses.sql',import.meta.url),'utf8');
const facilityMigration=readFileSync(new URL('../supabase/migrations/20270113000000_live_facility_service_locations.sql',import.meta.url),'utf8');
const facilityDonMigration=readFileSync(new URL('../supabase/migrations/20270114000000_facility_don_link_enforcement.sql',import.meta.url),'utf8');

test('admin enters structured service addresses instead of latitude, longitude, or radius',()=>{
 assert.match(ui,/Verified service address/);
 assert.match(ui,/Street address/);
 assert.match(ui,/ZIP code/);
 assert.doesNotMatch(ui,/label: 'Service latitude'/);
 assert.doesNotMatch(ui,/label: 'Service longitude'/);
 assert.doesNotMatch(ui,/label: 'Clock-in radius/);
 assert.match(ui,/admin-service-location/);
});

test('address typing uses debounced accessible Google suggestions and preserves the selected place',()=>{
 assert.match(ui,/function AddressSuggestor/);
 assert.match(ui,/window\.setTimeout\(async\(\)=>/);
 assert.match(ui,/admin-address-suggestions/);
 assert.match(ui,/admin-address-details/);
 assert.match(ui,/role="combobox"/);
 assert.match(ui,/role="listbox"/);
 assert.match(ui,/ArrowDown/);
 assert.match(ui,/placeId:servicePlaceId\|\|null/);
 assert.match(ui,/Address confirmed\. Street, city, state, and ZIP were filled from Google\./);
 assert.match(ui,/autoComplete="address-level2"/);
 assert.match(ui,/autoComplete="address-level1"/);
 assert.match(ui,/autoComplete="postal-code"/);
});

test('protected server geocoding verifies a Maryland address before saving',()=>{
 assert.match(server,/locations\.post\('\/admin-address-suggestions'/);
 assert.match(server,/locations\.post\('\/admin-address-details'/);
 assert.match(server,/places\.googleapis\.com\/v1\/places:autocomplete/);
 assert.match(server,/includedPrimaryTypes:\['street_address','premise','subpremise'\]/);
 assert.match(server,/locationRestriction/);
 assert.match(server,/locations\.post\('\/admin-service-location'/);
 assert.match(server,/client\.rpc\('orellis_has_admin_permission',\{requested_capability:'operations\.manage'\}\)/);
 assert.match(server,/places\.googleapis\.com\/v1\/places:searchText/);
 assert.match(server,/state==='MD'&&country==='US'/);
 assert.match(server,/service_latitude:place\.location\.latitude/);
 assert.match(server,/service_longitude:place\.location\.longitude/);
 assert.match(server,/places\.googleapis\.com\/v1\/places\/\$\{encodeURIComponent\(selectedId\)\}/);
 assert.match(server,/const verified=place&&structuredAddress\(place\)/);
 assert.match(server,/\.\.\.input\.payload,address:verified\.address,city:verified\.city,state:verified\.state,postal_code:verified\.postal_code/);
 assert.doesNotMatch(server,/const payload=\{\.\.\.input\.payload,\.\.\.verified/);
});

test('database fixes every service clock-in radius just under 300 feet',()=>{
 assert.match(migration,/alter column geofence_radius_m set default 91/g);
 assert.match(migration,/update public\.clients set geofence_radius_m=91/);
 assert.match(migration,/update public\.facilities set geofence_radius_m=91/);
 assert.match(migration,/geofence_radius_m=91/);
 assert.match(migration,/facilities add column if not exists address/);
});

test('database stores canonical state and postal columns for clients and facilities',()=>{
 assert.match(structuredMigration,/clients add column if not exists state/);
 assert.match(structuredMigration,/clients add column if not exists postal_code/);
 assert.match(structuredMigration,/facilities add column if not exists state/);
 assert.match(structuredMigration,/facilities add column if not exists postal_code/);
 assert.match(structuredMigration,/canonical_state<>'MD'/);
 assert.match(structuredMigration,/\^\[0-9\]\{5\}/);
});

test('facility saves use a current versioned contract that accepts verified address evidence',()=>{
 assert.match(server,/client\.rpc\('orellis_admin_save_facility_v2'/);
 assert.match(facilityMigration,/create or replace function public\.orellis_admin_save_facility_v2/);
 assert.match(facilityMigration,/payload:=payload-'formattedAddress'/);
 assert.match(facilityMigration,/'service_latitude','service_longitude','geofence_radius_m'/);
 assert.match(facilityMigration,/FACILITY_CREATED_V2/);
 assert.match(ui,/facility service-location repair/);
});

test('facility creation requires an active linked DON for protected workspace actions',()=>{
 assert.match(ui,/Active facility DON \/ manager.*required: true/);
 assert.match(ui,/person\.access_status==='ACTIVE'/);
 assert.match(facilityMigration,/if manager is null or not exists/);
 assert.match(facilityDonMigration,/before insert or update of don_user_id on public\.facilities/);
 assert.match(facilityDonMigration,/role='facility_don' and access_status='ACTIVE'/);
});
