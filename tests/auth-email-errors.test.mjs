import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../supabase/functions/server/auth-email-errors.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {authEmailFailure}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('existing Auth identities are directed to linking or password reset',()=>{
 const result=authEmailFailure({code:'user_already_exists',message:'already registered'},'invite');
 assert.equal(result.status,409);assert.match(result.message,/Link the existing identity/);
});
test('Auth email throttling has a bounded retry instruction',()=>{
 const result=authEmailFailure({status:429,message:'email rate limit exceeded'},'invite');
 assert.equal(result.status,429);assert.match(result.message,/cooldown/);
});
test('SMTP and redirect failures receive distinct safe configuration guidance',()=>{
 assert.match(authEmailFailure({message:'Error sending invite email via SMTP'},'invite').message,/smtp\.resend\.com/);
 assert.match(authEmailFailure({code:'validation_failed',message:'redirect URL is not allowed'},'invite').message,/auth\/complete/);
});
