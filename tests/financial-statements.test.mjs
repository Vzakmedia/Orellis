import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const statements=fs.readFileSync(new URL('../src/FinancialStatements.tsx',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');

test('family and facility accounts receive grouped downloadable financial statements',()=>{
 assert.match(statements,/Per visit/);
 assert.match(statements,/Daily/);
 assert.match(statements,/Weekly/);
 assert.match(statements,/Monthly/);
 assert.match(statements,/Download financial statement PDF/);
 assert.match(app,/AccountFinancialStatement entries=\{familyFinancialEntries\}/);
 assert.match(app,/AccountFinancialStatement entries=\{facilityFinancialEntries\}/);
});

test('staff earnings roll by biweekly period and preserve month year and prior-period history',()=>{
 assert.match(statements,/Math\.floor\(day \/ 14\) \* 14/);
 assert.match(statements,/This month/);
 assert.match(statements,/By year/);
 assert.match(statements,/Since joining/);
 assert.match(statements,/Previous pay periods/);
 assert.match(app,/Current pay-period hours/);
 assert.match(app,/StaffEarningsPanel entries=\{staffFinancialEntries\}/);
});

test('financial PDFs use Orellis branding and do not pretend to be provider-issued tax records',()=>{
 assert.match(statements,/await addOrellisDocumentHeader\(pdf\)/);
 assert.match(statements,/Download current pay statement/);
 assert.match(statements,/not official paystubs or tax forms/);
 assert.doesNotMatch(app,/Payroll and tax document delivery are not connected/);
});
