import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const rulesSource=fs.readFileSync(new URL('../supabase/functions/server/email-rules.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(rulesSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const rules=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const server=fs.readFileSync(new URL('../supabase/functions/server/resend-email.ts',import.meta.url),'utf8');
const migration=fs.readFileSync(new URL('../supabase/migrations/20261218000000_website_email_inquiries.sql',import.meta.url),'utf8');
const permissionsMigration=fs.readFileSync(new URL('../supabase/migrations/20270205000000_website_inquiry_service_role_permissions.sql',import.meta.url),'utf8');
const inboxMigration=fs.readFileSync(new URL('../supabase/migrations/20270206000000_admin_inquiry_inbox.sql',import.meta.url),'utf8');
const outboundMigration=fs.readFileSync(new URL('../supabase/migrations/20270207000000_website_inquiry_outbound_email.sql',import.meta.url),'utf8');
const webhookMigration=fs.readFileSync(new URL('../supabase/migrations/20261222000000_resend_webhooks.sql',import.meta.url),'utf8');
const webhook=fs.readFileSync(new URL('../supabase/functions/server/resend-webhook.ts',import.meta.url),'utf8');
const form=fs.readFileSync(new URL('../src/website/WebsiteInquiryForm.tsx',import.meta.url),'utf8');

const valid={requestId:'018f47a7-893b-7cc2-8f44-a6d9f14433dd',name:'Jordan Lee',email:'jordan@example.com',kind:'HOME_CARE',message:'I would like general information about services.',privacyAccepted:true,website:''};
test('public inquiries are bounded and reject extra or malformed fields',()=>{
 assert.deepEqual(rules.parsePublicInquiry(valid),valid);
 assert.equal(rules.parsePublicInquiry({...valid,pathway:'home-care'}).pathway,'home-care');
 assert.equal(rules.parsePublicInquiry({...valid,pathway:'private'}),null);
 for(const value of [{...valid,name:'A'},{...valid,email:'bad'},{...valid,message:'short'},{...valid,kind:'CLINICAL'},{...valid,privateData:'x'}])assert.equal(rules.parsePublicInquiry(value),null);
 assert.equal(rules.safeHeader('safe\r\nBcc: attacker@example.com'),'safe Bcc: attacker@example.com');
});
test('public inquiry validation agrees with database character limits and rejects null bytes',()=>{
 assert.equal(rules.parsePublicInquiry({...valid,name:'𠮷'}),null);
 assert.equal(rules.parsePublicInquiry({...valid,message:'😀'.repeat(10)}),null);
 assert.equal(rules.parsePublicInquiry({...valid,message:`${valid.message}\0`}),null);
 assert.ok(rules.parsePublicInquiry({...valid,name:'𠮷田',message:'😀'.repeat(20)}));
});
test('Resend credentials remain server-only and email uses the HTTPS API',()=>{
 assert.match(server,/Deno\.env\.get\("RESEND_API_KEY"\)/);
 assert.match(server,/https:\/\/api\.resend\.com\/emails/);
 assert.match(server,/sender="admin@orellis\.org"/);
 assert.doesNotMatch(server,/elloris\.org|HOSTINGER_SMTP_USERNAME/);
 assert.match(server,/Idempotency-Key/);
 assert.doesNotMatch(server,/Deno\.connectTls|HOSTINGER_SMTP_PASSWORD/);
 assert.doesNotMatch(form,/RESEND_API_KEY|api\.resend\.com/);
});
const intake=server.slice(server.indexOf('resendEmail.on("POST"'),server.indexOf('async function administrator'));
test('both public contact routes alert staff only after a new enquiry has been saved',()=>{
 assert.match(intake,/\["\/inquiries","\/email\/contact"\]/);
 assert.match(intake,/orellis_website_inquiries"\)\.upsert[\s\S]*source_pathway[\s\S]*ignoreDuplicates:true/);
 assert.match(intake,/recent\.count.*>=3/);
 assert.match(intake,/if\(stored\.error\)[\s\S]*if\(stored\.data\)[\s\S]*deliverInquiryEmail\(db,id,id,allowed\.origin\)/);
 assert.match(intake,/if\(existing\.data\)return c\.json\(confirmation\)/);
 assert.match(intake,/waitUntil\(alert\)/);
 const alertTemplate=server.slice(server.indexOf('function staffAlert'),server.indexOf('async function deliverInquiryEmail'));
 assert.match(alertTemplate,/category[\s\S]*\/admin\?view=messages/);
 assert.doesNotMatch(alertTemplate,/replyTo|recipient|input\.message/);
 assert.match(migration,/revoke all on public\.orellis_website_inquiries from public,anon,authenticated/);
 assert.match(form,/Do not include patient names, diagnoses, medications/);
 assert.match(form,/\/make-server-34b2ba1e\/inquiries/);
});
test('manual reply accepts only identifiers and text, and dispatch binds its recipient to the stored enquiry',()=>{
 const reply={inquiryId:valid.requestId,replyId:'018f47a7-893b-7cc2-8f44-a6d9f14433de',message:'  Thank you for reaching out.  '};
 assert.equal(rules.parseInquiryReply(reply).message,'Thank you for reaching out.');
 for(const invalid of [{...reply,to:valid.email},{...reply,message:'short'},{...reply,message:'😀'.repeat(10)},{...reply,replyId:reply.inquiryId},{...reply,message:`${reply.message}\0`}])assert.equal(rules.parseInquiryReply(invalid),null);
 assert.match(outboundMigration,/case when email_kind='REPLY' then enquiry\.email end/);
 assert.match(outboundMigration,/auth\.role\(\) is distinct from 'service_role'/);
 assert.match(outboundMigration,/orellis_reserve_inquiry_email\(uuid,uuid,text,uuid,text\) to service_role/);
 assert.match(outboundMigration,/m\.created_at<now\(\)-interval '23 hours'/);
 assert.match(server,/post\("\/inquiries\/reply"[\s\S]*auth=await administrator\(bearer\)[\s\S]*actor:auth\.userId/);
 assert.match(server,/to:work\.recipient[\s\S]*replyTo:"admin@orellis\.org"/);
});
test('admin replies send a signed HTML email with the public logo and a plain-text fallback',()=>{
 const message='Thank you for reaching out.\r\n\r\nPlease use <this> & "that" with Jordan\'s team.';
 const {text,html}=rules.signedInquiryReply(message);
 assert.equal(text,'Thank you for reaching out.\n\nPlease use <this> & "that" with Jordan\'s team.\n\n-- \nOrellis Care Partners\nadmin@orellis.org\nhttps://www.orellis.org');
 assert.match(html,/Thank you for reaching out\.<br><br>Please use &lt;this&gt; &amp; &quot;that&quot; with Jordan&#39;s team\./);
 assert.doesNotMatch(html,/<this>/);
 assert.match(html,/<img src="https:\/\/www\.orellis\.org\/images\/orellis-document-logo\.png" alt="Orellis Care Partners logo"/);
 assert.match(html,/<strong>Orellis Care Partners<\/strong>[\s\S]*mailto:admin@orellis\.org/);
 assert.ok(fs.existsSync(new URL('../public/images/orellis-document-logo.png',import.meta.url)));
 assert.match(server,/reply\?\{to:work\.recipient,subject:[^,]+,\.\.\.signedInquiryReply\(work\.body\)[\s\S]*?:\{to:"admin@orellis\.org",\.\.\.staffAlert/);
 assert.match(server,/text:input\.text,\.\.\.\(input\.html\?\{html:input\.html\}:\{\}\)/);
});
test('only the server role has explicit inquiry access and storage failures stop before email',()=>{
 assert.match(permissionsMigration,/revoke all on table public\.orellis_website_inquiries from public, anon, authenticated/);
 assert.match(permissionsMigration,/grant select, insert, update on table public\.orellis_website_inquiries to service_role/);
 assert.match(server,/if\(existing\.error\)[\s\S]*?logInquiryStorageFailure\("lookup",input\.requestId,existing\.error\)/);
 assert.match(intake,/if\(stored\.error\)[\s\S]*?logInquiryStorageFailure\("insert",input\.requestId,stored\.error\)[\s\S]*?Your inquiry could not be saved\.",reference:input\.requestId/);
 assert.match(server,/console\.error\("Website inquiry storage failed",\{operation,reference,code\}\)/);
 assert.match(form,/Your entries are still in the form/);
});
test('inbox listing and updates require verified Communications access and isolate read receipts by admin',()=>{
 assert.equal(inboxMigration.match(/coalesce\(auth\.jwt\(\)->>'aal',''\) <> 'aal2'/g)?.length,2);
 assert.equal(inboxMigration.match(/orellis_has_admin_permission\('communications\.manage'\) is not true/g)?.length,2);
 assert.match(inboxMigration,/revoke all on table public\.orellis_website_inquiry_reads from public,anon,authenticated/);
 assert.match(inboxMigration,/primary key\(inquiry_id,reader_id\)/);
 assert.match(inboxMigration,/values\(target,auth\.uid\(\)\)/);
 assert.match(inboxMigration,/where inquiry_id=target and reader_id=auth\.uid\(\)/);
 assert.match(inboxMigration,/set workflow_status=next_status/);
});
test('public enquiries include the gateway credential and require a matching reference before showing success',()=>{
 assert.match(form,/apikey:publicAnonKey,Authorization:`Bearer \$\{publicAnonKey\}`/);
 assert.match(form,/body\.reference===payload\.requestId/);
 assert.match(form,/if\(!reference\|\|typeof body\?\.message!==['"]string['"]\)/);
});
test('Resend webhooks verify raw signatures, deduplicate events, and avoid inbound content',()=>{
 assert.match(server,/RESEND_WEBHOOK_SECRET/);
 assert.match(server,/svix-id/);assert.match(server,/svix-timestamp/);assert.match(server,/svix-signature/);
 assert.match(webhook,/HMAC/);assert.match(webhook,/5\*60\*1000/);
 assert.match(webhookMigration,/on conflict\(webhook_id\) do nothing/);
 assert.match(webhookMigration,/orellis_email_suppressions/);
 assert.doesNotMatch(webhookMigration,/message_body|attachment|subject text|recipient_email/);
});
