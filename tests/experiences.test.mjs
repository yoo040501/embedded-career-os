import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {listExperiences,syncExperiences,updateExperience} from '../worker/experiences.js';
import worker from '../worker/index.js';
function database(){
  const sql=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
  return {prepare(query){return {values:[],bind(...v){this.values=v;return this;},async first(){return sql.prepare(query).get(...this.values)??null;},async all(){return {results:sql.prepare(query).all(...this.values)};},async run(){return {meta:{changes:Number(sql.prepare(query).run(...this.values).changes)}};}};},async batch(items){sql.exec('BEGIN');try{const out=[];for(const item of items)out.push(await item.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const candidate=(more={})=>({repoId:'123',repoFullName:'example/team-project',ownerType:'organization',visibility:'private',title:'시스템 프로젝트',summary:'팀 프로젝트 개요',contribution:'본인 담당 범위 확인 필요',tags:['C'],context:'시스템 프로그래밍',caveats:'소속만으로 구현 경험을 판단하지 않음',checkedAt:'2026-12-01T01:00:00Z',contributionStatus:'needs_review',sources:[{kind:'readme',label:'README',url:'https://github.com/example/team-project/blob/main/README.md'}],...more});
test('stable repo identity deduplicates; refresh keeps user edits, notes and adopted/excluded state',async()=>{
 const db=database();let r=await syncExperiences(db,{runId:'first',experiences:[candidate()]});const e=r.experiences[0];assert.equal(e.disposition,'candidate');
 await updateExperience(db,{id:e.id,expectedRevision:e.revision,patch:{title:'내가 수정한 제목',note:'비공개 메모',disposition:'accepted'}});
 r=await syncExperiences(db,{runId:'refresh',experiences:[candidate({title:'새 자동 제목',summary:'새 개요',checkedAt:'2026-12-02T01:00:00Z'})]});
 assert.equal(r.experiences.length,1);assert.equal(r.experiences[0].title,'내가 수정한 제목');assert.equal(r.experiences[0].summary,'새 개요');assert.equal(r.experiences[0].note,'비공개 메모');assert.equal(r.experiences[0].disposition,'accepted');
 await updateExperience(db,{id:e.id,expectedRevision:r.experiences[0].revision,patch:{disposition:'excluded'}});
 await syncExperiences(db,{runId:'next',experiences:[candidate({checkedAt:'2026-12-03T01:00:00Z'})]});assert.equal((await listExperiences(db)).experiences.length,0);
 assert.equal((await listExperiences(db,true)).experiences[0].disposition,'excluded');
});
test('old research, retry and missing repos never erase newer records',async()=>{
 const db=database();const r=await syncExperiences(db,{runId:'a',experiences:[candidate()]});await syncExperiences(db,{runId:'a',experiences:[candidate()]});assert.equal((await listExperiences(db)).experiences[0].revision,r.experiences[0].revision);
 await syncExperiences(db,{runId:'older',experiences:[candidate({checkedAt:'2026-11-01',summary:'stale'})]});assert.equal((await listExperiences(db)).experiences[0].summary,'팀 프로젝트 개요');
 await syncExperiences(db,{runId:'absent',experiences:[]});assert.equal((await listExperiences(db)).experiences.length,1);
});
test('reject mismatched/unsafe sources and unsupported ownership claims before any batch write',async()=>{
 const db=database();await assert.rejects(syncExperiences(db,{runId:'bad',experiences:[candidate(),candidate({repoId:'456',sources:[{kind:'readme',url:'https://evil.example/file'}]})]}));assert.equal((await listExperiences(db)).experiences.length,0);
 await assert.rejects(syncExperiences(db,{runId:'claim',experiences:[candidate({contributionStatus:'evidence_found'})]}));
 await assert.rejects(syncExperiences(db,{runId:'wrong-repo',experiences:[candidate({sources:[{kind:'repository',url:'https://github.com/example/another'}]})]}));
 await syncExperiences(db,{runId:'proof',experiences:[candidate({contributionStatus:'evidence_found',sources:[{kind:'pull_request',url:'https://github.com/example/team-project/pull/1',label:'본인 PR',author:'yoo040501'}]})]});assert.equal((await listExperiences(db)).experiences[0].contributionStatus,'evidence_found');
});
test('revision conflict preserves prior edits and rejects mutation of verified sources',async()=>{
 const db=database();const e=(await syncExperiences(db,{runId:'init',experiences:[candidate()]})).experiences[0];await updateExperience(db,{id:e.id,expectedRevision:e.revision,patch:{summary:'saved'}});
 await assert.rejects(updateExperience(db,{id:e.id,expectedRevision:e.revision,patch:{summary:'stale'}}),e=>e.status===409);
 await assert.rejects(updateExperience(db,{id:e.id,expectedRevision:e.revision,patch:{sources:[]}}));
 assert.equal((await listExperiences(db)).experiences[0].summary,'saved');
});
test('browser/API and MCP experience routes require owner; authenticated sync/readback works',async()=>{
 const env={DB:database()},headers={'Content-Type':'application/json','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'yoo040501@gmail.com'};
 assert.equal((await worker.fetch(new Request('https://site.test/api/experiences'),env)).status,401);
 assert.equal((await worker.fetch(new Request('https://site.test/api/experiences',{headers:{...headers,'oai-authenticated-user-email':'other@example.com'}}),env)).status,403);
 assert.equal((await worker.fetch(new Request('https://site.test/api/experiences',{method:'PATCH',headers:{...headers,Origin:'https://evil.example'},body:'{}'}),env)).status,403);
 const call=async(name,args)=>{const response=await worker.fetch(new Request('https://site.test/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),env);return (await response.json()).result;};
 assert.equal((await call('career_sync_experiences',{runId:'mcp',experiences:[candidate()]})).isError,undefined);
 const read=await call('career_list_experiences',{includeExcluded:true});assert.equal(JSON.parse(read.content[0].text).experiences.length,1);
 const e=JSON.parse(read.content[0].text).experiences[0];const patch=await worker.fetch(new Request('https://site.test/api/experiences',{method:'PATCH',headers,body:JSON.stringify({id:e.id,expectedRevision:e.revision,patch:{disposition:'accepted'}})}),env);assert.equal(patch.status,200);assert.equal((await patch.json()).disposition,'accepted');
});
