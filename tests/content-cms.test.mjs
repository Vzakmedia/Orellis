import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const modelSource=fs.readFileSync(new URL('../src/content-cms.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(modelSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const model=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const sql=fs.readFileSync(new URL('../supabase/migrations/20261211000000_content_cms.sql',import.meta.url),'utf8');
const admin=fs.readFileSync(new URL('../src/ContentCms.tsx',import.meta.url),'utf8');
const publicParser=fs.readFileSync(new URL('../src/website/public-cms.ts',import.meta.url),'utf8');

test('CMS parser retains only the approved page and field structure',()=>{
 const parsed=model.parseCmsDocument('website.home',{sections:[{key:'hero',type:'hero',visible:true,order:9,script:'bad',fields:{title:'Managed title',primary_href:'javascript:alert(1)',patient_name:'private'}}]});
 const hero=parsed.sections.find(section=>section.key==='hero');
 assert.equal(hero.fields.title,'Managed title');
 assert.equal(hero.fields.primary_href,'#');
 assert.equal('patient_name' in hero.fields,false);
 assert.equal('script' in hero,false);
 assert.ok(parsed.sections.some(section=>section.key==='coverage'),'missing approved sections fall back safely');
});

test('CMS links are limited to internal routes and page anchors',()=>{
 for(const value of ['#contact','/website','/website/about','/website?inquiry=home-care#contact','/workspace','/agencies'])assert.equal(model.safeCmsHref(value),value);
 for(const value of ['https://example.com','//example.com','javascript:alert(1)','mailto:private@example.com','data:text/html,bad'])assert.equal(model.safeCmsHref(value),'#');
});

test('database contract separates drafts, publication history and public snapshots',()=>{
 assert.match(sql,/create table public\.orellis_cms_documents/);
 assert.match(sql,/create table public\.orellis_cms_revisions/);
 assert.match(sql,/published jsonb/);
 assert.match(sql,/orellis_admin_restore_cms/);
 assert.match(sql,/Restore|CMS_REVISION_RESTORED_TO_DRAFT/i);
 assert.match(sql,/where published is not null/);
 const publicFunction=sql.slice(sql.indexOf('create or replace function public.orellis_public_cms'));
 assert.doesNotMatch(publicFunction,/jsonb_build_object\([^)]*'draft'/);
});

test('CMS media and rendering remain constrained',()=>{
 assert.match(sql,/allowed_mime_types.*image\/jpeg.*image\/png.*image\/webp/);
 assert.match(sql,/5242880/);
 assert.match(sql,/length\(trim\(image_alt\)\) not between 3 and 300/);
 assert.match(publicParser,/\^editorial\\\//);
 assert.doesNotMatch(admin,/dangerouslySetInnerHTML/);
});

test('publishing uses optimistic revision and live snapshot checks',()=>{
 assert.match(sql,/expected_revision is distinct from current_row\.draft_revision/);
 assert.match(sql,/expected_live_version is distinct from md5/);
 assert.match(admin,/expected_revision:row\.draft_revision/);
 assert.match(admin,/expected_live_version:row\.live_version/);
});

test('missing CMS setup provides the exact migration download',()=>{
 assert.match(admin,/20261211000000_content_cms\.sql\?raw/);
 assert.match(admin,/Download structured CMS SQL/);
 assert.match(admin,/paste its complete contents—not the filename/);
 assert.match(sql,/notify pgrst,'reload schema'/);
});
