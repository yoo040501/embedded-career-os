import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker,{syncJobs,updateJob,listJobs,importJobs,canonicalUrl} from '../worker/index.js';
function database(){
  const sql=new DatabaseSync(':memory:');
  for(const name of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+name,'utf8'));
  const db={prepare(query){const statement={query,values:[],bind(...values){this.values=values;return this;},async first(){return sql.prepare(query).get(...this.values)??null;},async all(){return {results:sql.prepare(query).all(...this.values)};},async run(){const result=sql.prepare(query).run(...this.values);return {meta:{changes:Number(result.changes)}};}};return statement;},async batch(statements){sql.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};return db;
}
const sample=(more={})=>({company:'검증 회사',role:'STM32 펌웨어',sourceUrl:'https://www.jobkorea.co.kr/Recruit/GI_Read/123?sc=225',checkedAt:'2026-11-29T00:00:00Z',skills:['C','STM32'],deadline:null,publicationState:'open',...more});
test('source URL variants deduplicate without losing user status, exclusion, note or overrides',async()=>{
  const db=database();let result=await syncJobs(db,{runId:'first',jobs:[sample()]});const old=result.jobs[0];
  await updateJob(db,{id:old.id,expectedRevision:old.revision,patch:{status:'지원완료',excluded:true,note:'지원 완료 메모',priority:'A+'}});
  result=await syncJobs(db,{runId:'second',jobs:[sample({sourceUrl:'https://m.jobkorea.co.kr/Recruit/GI_Read/123',role:'갱신된 직무',checkedAt:'2026-11-30T00:00:00Z',priority:'B'})]});
  assert.equal(result.jobs.length,1);const j=result.jobs[0];assert.equal(j.role,'갱신된 직무');assert.equal(j.status,'지원완료');assert.equal(j.excluded,true);assert.equal(j.note,'지원 완료 메모');assert.equal(j.priority,'A+');assert.equal((await listJobs(db)).jobs.length,0);
});
test('retrying the same run is idempotent; absent jobs are retained',async()=>{
  const db=database();const a={runId:'one',jobs:[sample()]};const r=await syncJobs(db,a);await syncJobs(db,a);await syncJobs(db,{runId:'empty',jobs:[]});const j=(await listJobs(db,true)).jobs[0];assert.equal(j.revision,r.jobs[0].revision);assert.equal(j.id,r.jobs[0].id);
});
test('older verification cannot replace newer research',async()=>{const db=database();await syncJobs(db,{runId:'new',jobs:[sample({role:'new',checkedAt:'2026-11-30T00:00:00Z'})]});await syncJobs(db,{runId:'old',jobs:[sample({role:'old'})]});assert.equal((await listJobs(db)).jobs[0].role,'new');});
test('conflicting user edits are rejected and do not clobber prior edits',async()=>{const db=database();const j=(await syncJobs(db,{runId:'r',jobs:[sample()]})).jobs[0];await updateJob(db,{id:j.id,expectedRevision:j.revision,patch:{note:'first'}});await assert.rejects(updateJob(db,{id:j.id,expectedRevision:j.revision,patch:{note:'stale'}}),e=>e.status===409);assert.equal((await listJobs(db)).jobs[0].note,'first');});
test('invalid research batch does not partially write',async()=>{const db=database();await assert.rejects(syncJobs(db,{runId:'invalid',jobs:[sample(),sample({sourceUrl:'javascript:alert(1)'})]}));assert.equal((await listJobs(db)).jobs.length,0);});
test('migration only inserts missing records; retry cannot overwrite status or notes',async()=>{const db=database();const data={id:'legacy-1',company:'legacy',role:'FW',status:'지원예정',note:'old'};let r=await importJobs(db,{jobs:[data]});await updateJob(db,{id:data.id,expectedRevision:r.jobs[0].revision,patch:{note:'new',excluded:true}});r=await importJobs(db,{jobs:[data]});assert.equal(r.jobs[0].note,'new');assert.equal(r.jobs[0].excluded,true);});
test('browser and MCP writes reject anonymous/non-owner and cross-origin requests',async()=>{
  const env={DB:database()};let r=await worker.fetch(new Request('https://site.test/api/jobs'),env);assert.equal(r.status,401);
  r=await worker.fetch(new Request('https://site.test/api/jobs',{headers:{'oai-authenticated-user-id':'someone','oai-authenticated-user-email':'other@example.com'}}),env);assert.equal(r.status,403);
  r=await worker.fetch(new Request('https://site.test/api/jobs',{headers:{origin:'https://evil.test'}}),env);assert.equal(r.status,403);
  r=await worker.fetch(new Request('https://site.test/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'career_sync_jobs',arguments:{runId:'x',jobs:[]}}})}),env);assert.equal(r.status,401);
});
test('authenticated MCP writes and reads persisted results',async()=>{
  const env={DB:database()},call=async(name,args)=>{const r=await worker.fetch(new Request('https://site.test/mcp',{method:'POST',headers:{'Content-Type':'application/json','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'yoo040501@gmail.com'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),env);return (await r.json()).result;};
  const result=await call('career_sync_jobs',{runId:'mcp',jobs:[sample()]});assert.equal(result.isError,undefined);const read=await call('career_list_jobs',{});assert.equal(JSON.parse(read.content[0].text).jobs.length,1);
});
test('canonical Saramin links match mobile/desktop and reject credentials',()=>{assert.equal(canonicalUrl('https://m.saramin.co.kr/job-search/view?rec_idx=55669781'),canonicalUrl('https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=55669781'));assert.throws(()=>canonicalUrl('https://user:pass@example.com/job'));});
