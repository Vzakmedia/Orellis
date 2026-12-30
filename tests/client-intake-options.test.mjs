import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const ui=fs.readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const sql=fs.readFileSync(new URL('../supabase/migrations/20261224000000_client_intake_options.sql',import.meta.url),'utf8');

test('client intake dropdowns load all three option sets from one admin RPC',()=>{
 assert.match(ui,/orellis_admin_client_intake_options/);
 assert.match(ui,/options: clientOptions\.service_tiers/);
 assert.match(ui,/options: clientOptions\.payer_types/);
 assert.match(ui,/options: clientOptions\.supervising_rns/);
 assert.doesNotMatch(ui,/\{ key: 'supervising_rn_name', label: 'Supervising RN'/);
});
test('database governs active intake options and supervising RN relationships',()=>{
 assert.match(sql,/create table if not exists public\.orellis_service_tiers/);
 assert.match(sql,/create table if not exists public\.orellis_payer_types/);
 assert.match(sql,/add column if not exists supervising_rn_id uuid references public\.profiles/);
 assert.match(sql,/role='clinician_rn' and access_status='ACTIVE'/);
 assert.match(sql,/Choose an active service tier and payer type/);
 assert.match(sql,/Choose an active supervising RN/);
 assert.match(sql,/revoke all on public\.orellis_service_tiers,public\.orellis_payer_types from public,anon,authenticated/);
});
