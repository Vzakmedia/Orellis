import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL(
    "../supabase/migrations/20270118000000_tax_documents_license_evidence.sql",
    import.meta.url,
  ),
  "utf8",
);
const taxUi = fs.readFileSync(new URL("../src/TaxDocuments.tsx", import.meta.url), "utf8");
const verificationUi = fs.readFileSync(
  new URL("../src/ProfileSettings.tsx", import.meta.url),
  "utf8",
);

test("W-2 records use private provider references and own-staff access without raw tax identifiers", () => {
  assert.match(migration, /create table if not exists public\.tax_documents/);
  assert.match(migration, /staff_id=public\.orellis_v2_me\(\)/);
  assert.match(migration, /bucket_id='tax-documents'/);
  assert.match(migration, /public\.orellis_mfa_satisfied\(\)/);
  assert.doesNotMatch(
    migration,
    /\b(ssn|social_security|taxpayer_identification)\s+(text|varchar|char)/i,
  );
  assert.match(taxUi, /does not request or display your Social Security number/);
  assert.match(taxUi, /No\s+sample W-2 is generated/);
});

test("license decisions distinguish primary-source method, jurisdiction, and provider evidence", () => {
  for (const field of [
    "jurisdiction",
    "verification_method",
    "provider_name",
    "provider_reference",
  ])
    assert.match(migration, new RegExp(field));
  assert.match(migration, /MANUAL_PRIMARY_SOURCE/);
  assert.match(migration, /API_PRIMARY_SOURCE/);
  assert.match(verificationUi, /I am recording evidence,\s+not self-certifying a license/);
  assert.match(verificationUi, /orellis_review_credential_v2/);
});
