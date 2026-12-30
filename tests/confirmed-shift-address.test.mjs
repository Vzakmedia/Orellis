import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');

test('confirmed live shift details show the structured service address',()=>{
 assert.match(backend,/address\?: string; city: string; state\?: string; postal_code\?: string/);
 assert.match(backend,/address:c\.address, city:c\.city, state:c\.state, postal_code:c\.postal_code/);
 assert.match(app,/const selectedServiceLocation=/);
 assert.match(app,/selectedServiceLocation\.address/);
 assert.match(app,/Shift location/);
 assert.match(app,/<address className="mt-2 not-italic/);
});

test('available shift cards remain city-only',()=>{
 const card=app.slice(app.indexOf('function renderShiftCard'),app.indexOf('if ((stage ==='));
 assert.doesNotMatch(card,/selectedFullAddress|selectedServiceLocation|Shift location/);
});
