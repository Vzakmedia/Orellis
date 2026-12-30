import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
import { createHmac } from 'node:crypto';

const source=fs.readFileSync(new URL('../supabase/functions/server/twilio-rules.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const rules=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const endpoint=fs.readFileSync(new URL('../supabase/functions/server/twilio.ts',import.meta.url),'utf8');
const webhook=fs.readFileSync(new URL('../supabase/functions/server/twilio-webhook.ts',import.meta.url),'utf8');
const webhookCompiled=ts.transpileModule(webhook,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const webhookRules=await import(`data:text/javascript;base64,${Buffer.from(webhookCompiled).toString('base64')}`);
const sql=fs.readFileSync(new URL('../supabase/migrations/20261216000000_sms_governance.sql',import.meta.url),'utf8');
const ui=fs.readFileSync(new URL('../src/AdminReadiness.tsx',import.meta.url),'utf8');
const governance=fs.readFileSync(new URL('../src/SmsGovernanceAdmin.tsx',import.meta.url),'utf8');

test('Twilio identifiers and recipients are tightly validated',()=>{
 assert.equal(rules.e164('+13015550148'),'+13015550148');
 for(const value of ['3015550148','+0123456789','tel:+13015550148','+1 (301) 555-0148','+123'])assert.equal(rules.e164(value),null);
 assert.ok(rules.twilioSid.account.test(`AC${'a'.repeat(32)}`));
 assert.ok(rules.twilioSid.key.test(`SK${'1'.repeat(32)}`));
 assert.ok(rules.twilioSid.service.test(`MG${'f'.repeat(32)}`));
});

test('trial and opt-out errors receive actionable safe guidance',()=>{
 assert.match(rules.twilioError(21608),/trial account.*verified/i);
 assert.match(rules.twilioError(21610),/opted out/i);
 assert.match(rules.testMessage,/No reply is monitored.*call 911/);
});

test('Twilio diagnostic is server-only, MFA protected and fixed-content',()=>{
 assert.match(endpoint,/Deno\.env\.get\("TWILIO_API_KEY_SECRET"\)/);
 assert.match(endpoint,/claims\.aal!=="aal2"/);
 assert.match(endpoint,/Body:testMessage/);
 assert.match(endpoint,/TWILIO_TEST_SMS_APPROVED/);
 assert.doesNotMatch(ui,/TWILIO_API_KEY_SECRET/);
 assert.doesNotMatch(ui,/Twilio-verified trial recipient/);
 assert.match(ui,/SMS is not part of launch readiness/);
 assert.match(ui,/intentionally excluded from production requirements/);
 assert.match(endpoint,/typeof serviceBody\.account_sid==="string"/);
 assert.doesNotMatch(endpoint,/could not authenticate the configured Account SID/);
});

test('production messaging fails closed behind governance controls',()=>{
 for(const contract of ['orellis_sms_consents','orellis_sms_suppressions','orellis_sms_messages','orellis_sms_events','orellis_sms_reserve_send'])assert.match(sql,new RegExp(contract));
 assert.match(sql,/a2p_status<>'APPROVED'.*privacy_status<>'APPROVED'/s);
 assert.match(sql,/SMS rate limit reached/);
 assert.match(sql,/quiet_hours/);
 assert.match(sql,/idempotency_key uuid not null unique/);
 assert.match(governance,/Record purpose-specific consent/);
 assert.match(governance,/Approved fixed templates/);
});

test('signed webhooks enforce STOP HELP START and sanitized delivery events',()=>{
 assert.match(webhook,/HMAC.*SHA-1/s);
 assert.match(endpoint,/validTwilioSignature/);
 assert.match(endpoint,/INBOUND_\$\{action\}/);
 assert.match(endpoint,/orellis_sms_suppressions/);
 assert.match(endpoint,/STATUS_\$\{status\.toUpperCase\(\)\}/);
 assert.doesNotMatch(endpoint,/sanitized_payload:\\{[^}]*Body/s);
});

test('Twilio signature verification rejects tampering and keyword parsing is bounded',async()=>{
 const url='https://project.supabase.co/functions/v1/make-server-34b2ba1e/twilio/inbound';
 const parameters=new URLSearchParams({From:'+13015550148',Body:'STOP',MessageSid:`SM${'a'.repeat(32)}`});
 const signed=url+[...parameters.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>key+value).join('');
 const token='rotated-test-auth-token-value';
 const signature=createHmac('sha1',token).update(signed).digest('base64');
 assert.equal(await webhookRules.validTwilioSignature(url,parameters,signature,token),true);
 parameters.set('Body','START');
 assert.equal(await webhookRules.validTwilioSignature(url,parameters,signature,token),false);
 assert.equal(webhookRules.keyword(' stopall '),'STOP');
 assert.equal(webhookRules.keyword('help'),'HELP');
 assert.equal(webhookRules.keyword('YES'),'START');
 assert.equal(webhookRules.keyword('patient detail'),'OTHER');
 assert.doesNotMatch(webhookRules.twiml('<private>'),/<private>/);
});
