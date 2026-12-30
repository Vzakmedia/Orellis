import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app=fs.readFileSync('src/App.tsx','utf8');
const backend=fs.readFileSync('src/lib/backend.tsx','utf8');
const access=fs.readFileSync('supabase/migrations/20270122000000_staff_facility_manager_access.sql','utf8');

test('staff workspace prioritizes the nearest current confirmed assignment',()=>{
  assert.match(backend,/function prioritizedStaffShift/);
  assert.match(backend,/shift\.status === 'active'/);
  assert.match(backend,/shift\.status === 'confirmed' && Date\.parse\(shift\.ends_at\) > now/);
  assert.match(backend,/sort\(chronological\)\[0\]/);
  assert.match(backend,/shift\.floating_staff_id === profileId/);
});

test('next shift card shows the date and current facility branding',()=>{
  assert.match(app,/assignedDate=assigned\?new Date\(assigned\.starts_at\)\.toLocaleDateString/);
  assert.match(app,/facilityLogo:assignedFacility\?\.logo_url/);
  assert.match(app,/alt=\{`\$\{p\.facilityName\} logo`\}/);
  assert.match(app,/\{p\.date\}/);
  assert.match(app,/assignedFacility\?\.facility_type/);
  assert.match(access,/orellis_staff_assigned_facility/);
  assert.match(access,/orellis_facility_logo_read/);
  assert.match(access,/s\.assigned_staff_id,s\.floating_staff_id/);
});

test('assigned facility shifts show their active manager contact below the card',()=>{
  assert.match(access,/orellis_assigned_facility_manager_read/);
  assert.match(access,/public\.facility_managers fm/);
  assert.match(app,/Facility account manager/);
  assert.match(app,/modal === 'Facility manager profile'/);
  assert.match(app,/assignedManager\?\.avatar_url/);
  assert.match(app,/assignedManagerLink\?\.manager_title/);
});
