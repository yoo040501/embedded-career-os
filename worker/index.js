import {experienceTools,listExperiences,syncExperiences,updateExperience} from './experiences.js';
const HTML = '__EMBEDDED_HTML__';
const OWNER_EMAIL = 'yoo040501@gmail.com';
function authorize(req){
  if(!req.headers.get('oai-authenticated-user-id'))fail('인증된 사용자 연결이 필요합니다.',401);
  if(req.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)fail('사이트 소유자만 접근할 수 있습니다.',403);
}
const STATUSES = ['관심','지원예정','지원완료','보류','마감'];
const FIELDS = ['company','role','location','domain','posted','deadline','skills','duties','match','gaps','priority','sourceUrl','entryLevel','recommendedScore','publicationState','checkedAt'];
const EDITABLE = FIELDS.filter(k=>!['sourceUrl','checkedAt'].includes(k));
const json = (data,status=200) => new Response(JSON.stringify(data), {status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function text(v,max=8000){if(typeof v!=='string'||v.length>max)fail('문자열 형식 또는 길이가 올바르지 않습니다.');return v;}
function date(v){if(v===null||v==='')return null; if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail('날짜는 YYYY-MM-DD 형식이어야 합니다.');return v;}
export function canonicalUrl(value){
  let u;try{u=new URL(value);}catch{fail('원문 URL이 필요합니다.');}
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password)fail('HTTP(S) 원문 URL만 허용합니다.');
  u.hash=''; for(const key of [...u.searchParams.keys()])if(/^(utm_|ref$|sc$|tracking)/i.test(key))u.searchParams.delete(key);
  if(/(^|\.)saramin\.co\.kr$/.test(u.hostname)&&u.searchParams.get('rec_idx'))return 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx='+encodeURIComponent(u.searchParams.get('rec_idx'));
  const jk=u.pathname.match(/\/Recruit\/GI_Read\/(\d+)/i);if(/(^|\.)jobkorea\.co\.kr$/.test(u.hostname)&&jk)return 'https://www.jobkorea.co.kr/Recruit/GI_Read/'+jk[1];
  u.searchParams.sort();return u.href;
}
function research(input,required=true){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('공고 객체가 필요합니다.');
  const out={}; for(const key of FIELDS){if(!(key in input))continue;const v=input[key];
    if(['posted','deadline'].includes(key))out[key]=date(v);
    else if(key==='skills'){if(!Array.isArray(v)||v.length>40)fail('skills 배열은 최대 40개입니다.');out.skills=v.map(x=>text(x,120));}
    else if(key==='recommendedScore'){if(!Number.isFinite(v)||v<0||v>100)fail('적합도 점수 범위는 0~100입니다.');out[key]=v;}
    else if(key==='sourceUrl')out[key]=v?canonicalUrl(text(v,2048)):null;
    else if(key==='priority'){if(!['A+','A','A-','B+','B','C'].includes(v))fail('지원 우선순위 값이 올바르지 않습니다.');out[key]=v;}
    else if(key==='publicationState'){if(!['open','closed','unknown'].includes(v))fail('접수 상태가 올바르지 않습니다.');out[key]=v;}
    else if(key==='checkedAt'){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(v)||Number.isNaN(Date.parse(v))||Date.parse(v)>Date.now()+300000)fail('확인 시각이 올바르지 않습니다.');out[key]=new Date(v).toISOString();}
    else out[key]=text(v,key==='company'||key==='role'?300:8000);
  }
  if(required){if(!out.company?.trim()||!out.role?.trim())fail('회사명과 직무가 필요합니다.');return {location:'미확인',domain:'기타',posted:null,deadline:null,skills:[],duties:'',match:'',gaps:'',priority:'B',entryLevel:'미확인',publicationState:'unknown',...out};}
  return out;
}
function unpack(row){const r={...JSON.parse(row.research),...JSON.parse(row.overrides)};return {...r,id:row.id,status:row.status,selected:!!row.selected,excluded:!!row.excluded,note:row.note,revision:row.revision,updated:row.updated_at,createdAt:row.created_at};}
async function jobId(url){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));return 'job-'+[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,24);}
export async function listJobs(db,includeExcluded=false){
  const rows=await db.prepare('SELECT * FROM jobs ORDER BY updated_at DESC').all();
  const last=await db.prepare('SELECT * FROM sync_runs ORDER BY completed_at DESC LIMIT 1').first();
  return {jobs:rows.results.filter(r=>includeExcluded||!r.excluded).map(unpack),lastSync:last?{runId:last.id,completedAt:last.completed_at,count:last.count,summary:last.summary}:null};
}
export async function syncJobs(db,args){
  const runId=text(args.runId,200);if(!runId.trim())fail('runId가 필요합니다.');
  if(!Array.isArray(args.jobs)||args.jobs.length>50)fail('한 번에 최대 50개 공고를 동기화할 수 있습니다.');
  if(await db.prepare('SELECT id FROM sync_runs WHERE id=?').bind(runId).first())return {duplicateRun:true,...await listJobs(db,true)};
  const now=new Date().toISOString(),statements=[],seen=new Set();
  for(const item of args.jobs){const r=research(item);if(!r.sourceUrl||!r.checkedAt)fail('추천 공고에는 원문 URL과 확인 시각이 필요합니다.');
    if(seen.has(r.sourceUrl))continue; seen.add(r.sourceUrl);const id=await jobId(r.sourceUrl);
    statements.push(db.prepare(`INSERT INTO jobs (id,source_url,research,overrides,status,selected,excluded,note,revision,created_at,updated_at)
      VALUES (?,?,?,'{}','관심',0,0,'',1,?,?)
      ON CONFLICT(source_url) DO UPDATE SET research=excluded.research,revision=jobs.revision+1,updated_at=excluded.updated_at
      WHERE COALESCE(json_extract(jobs.research,'$.checkedAt'),'') <= json_extract(excluded.research,'$.checkedAt')`).bind(id,r.sourceUrl,JSON.stringify(r),now,now));
  }
  statements.push(db.prepare('INSERT OR IGNORE INTO sync_runs (id,completed_at,count,summary) VALUES (?,?,?,?)').bind(runId,now,seen.size,text(args.summary??'',4000)));
  await db.batch(statements);return {duplicateRun:false,...await listJobs(db,true)};
}
export async function updateJob(db,args){
  const id=text(args.id,120),p=args.patch;
  if(!p||typeof p!=='object'||Array.isArray(p))fail('patch 객체가 필요합니다.');
  if(!Number.isInteger(args.expectedRevision)||args.expectedRevision<1)fail('현재 revision을 먼저 조회하세요.');
  const row=await db.prepare('SELECT * FROM jobs WHERE id=?').bind(id).first();if(!row)fail('공고를 찾을 수 없습니다.',404);
  if(row.revision!==args.expectedRevision)fail('다른 변경이 먼저 저장되었습니다. 공고를 다시 조회하세요.',409);
  for(const key of Object.keys(p))if(![...EDITABLE,'status','selected','excluded','note'].includes(key))fail('수정할 수 없는 필드: '+key);
  const overrides={...JSON.parse(row.overrides),...research(Object.fromEntries(EDITABLE.filter(k=>k in p).map(k=>[k,p[k]])),false)};
  if(p.status!==undefined&&!STATUSES.includes(p.status))fail('지원 상태가 올바르지 않습니다.');
  for(const key of ['selected','excluded'])if(p[key]!==undefined&&typeof p[key]!=='boolean')fail(key+'는 boolean이어야 합니다.');
  const result=await db.prepare('UPDATE jobs SET overrides=?,status=?,selected=?,excluded=?,note=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?')
    .bind(JSON.stringify(overrides),p.status??row.status,p.selected===undefined?row.selected:Number(p.selected),p.excluded===undefined?row.excluded:Number(p.excluded),p.note===undefined?row.note:text(p.note,16000),new Date().toISOString(),id,args.expectedRevision).run();
  if(result.meta.changes!==1)fail('변경 충돌이 발생했습니다. 공고를 다시 조회하세요.',409);
  return unpack(await db.prepare('SELECT * FROM jobs WHERE id=?').bind(id).first());
}
export async function importJobs(db,args){
  if(!Array.isArray(args.jobs)||args.jobs.length>100)fail('최대 100개 공고만 가져올 수 있습니다.');
  const now=new Date().toISOString(),statements=[];
  for(const item of args.jobs){const r=research(item);r.checkedAt=undefined;r.publicationState='unknown';
    const id=r.sourceUrl?await jobId(r.sourceUrl):text(item.id||'manual-'+crypto.randomUUID(),120);
    if(!/^[a-zA-Z0-9_-]{1,120}$/.test(id))fail('공고 ID가 올바르지 않습니다.');
    if(item.status!==undefined&&!STATUSES.includes(item.status))fail('지원 상태가 올바르지 않습니다.');
    statements.push(db.prepare(`INSERT OR IGNORE INTO jobs (id,source_url,research,overrides,status,selected,excluded,note,revision,created_at,updated_at) VALUES (?,?,?,'{}',?,?,?,?,1,?,?)`).bind(id,r.sourceUrl??null,JSON.stringify(r),item.status??'관심',Number(!!item.selected),Number(!!item.excluded),text(item.note??'',16000),now,now));
  }
  if(statements.length)await db.batch(statements);return listJobs(db,true);
}
const jobProperties={company:{type:'string'},role:{type:'string'},location:{type:'string'},domain:{type:'string'},posted:{type:['string','null']},deadline:{type:['string','null']},skills:{type:'array',items:{type:'string'}},duties:{type:'string'},match:{type:'string'},gaps:{type:'string'},priority:{type:'string',enum:['A+','A','A-','B+','B','C']},sourceUrl:{type:'string'},entryLevel:{type:'string'},recommendedScore:{type:'number'},publicationState:{type:'string',enum:['open','closed','unknown']},checkedAt:{type:'string'}};
const toolList=[
  ...experienceTools,
  {name:'career_list_jobs',description:'List the owner\'s current job recommendations, source URLs, exclusions, application status, notes and revisions. Use includeExcluded=true before research or edits to preserve exclusions. Personal use; do not share this output publicly.',annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{includeExcluded:{type:'boolean'}},additionalProperties:false}},
  {name:'career_sync_jobs',description:'Add or refresh all verified recommendations from the MCU firmware search. Use a unique runId per search run, reuse it only for an identical retry. Canonical source URL deduplicates jobs. Keeps user edits, exclusions, application status and notes. Never remove absent jobs. Include an existing job with publicationState=closed only when its source confirms closure. Requires sourceUrl and checkedAt for every job. Return/read back persisted results.',annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true},inputSchema:{type:'object',required:['runId','jobs'],properties:{runId:{type:'string'},summary:{type:'string'},jobs:{type:'array',maxItems:50,items:{type:'object',required:['company','role','sourceUrl','checkedAt'],properties:jobProperties,additionalProperties:false}}},additionalProperties:false}},
  {name:'career_update_job',description:'Edit or exclude a specific job at the user\'s request. First list jobs and use its exact id and revision. excluded=true hides the job and keeps it excluded on future search refreshes; false restores it. Research-field edits are preserved as user overrides. On conflict, re-read instead of overwriting.',annotations:{readOnlyHint:false,destructiveHint:false},inputSchema:{type:'object',required:['id','expectedRevision','patch'],properties:{id:{type:'string'},expectedRevision:{type:'integer'},patch:{type:'object',properties:{...Object.fromEntries(EDITABLE.map(k=>[k,jobProperties[k]])),status:{type:'string',enum:STATUSES},selected:{type:'boolean'},excluded:{type:'boolean'},note:{type:'string'}},additionalProperties:false}},additionalProperties:false}}
];
async function body(req){if(!req.headers.get('content-type')?.includes('application/json'))fail('application/json 요청이 필요합니다.',415);const raw=await req.text();if(raw.length>300000)fail('요청이 너무 큽니다.',413);try{return JSON.parse(raw);}catch{fail('JSON 형식이 올바르지 않습니다.');}}
export default {async fetch(req,env){
  try{
    const url=new URL(req.url),origin=req.headers.get('origin');
    if(origin&&origin!==url.origin)fail('다른 출처의 요청은 허용하지 않습니다.',403);
    const db=env.DB?.withSession?env.DB.withSession('first-primary'):env.DB;
    if(url.pathname==='/mcp'&&req.method==='POST'){
      const rpc=await body(req),id=rpc.id??null;
      const reply=result=>json({jsonrpc:'2.0',id,result});
      if(rpc.method==='server/discover')return reply({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
      if(rpc.method==='initialize')return reply({protocolVersion:rpc.params?.protocolVersion??'2026-07-28',capabilities:{tools:{}},serverInfo:{name:'Embedded Career OS',version:'2.0.0'}});
      if(rpc.method==='tools/list')return reply({tools:toolList});
      if(rpc.method==='ping')return reply({});
      if(rpc.method?.startsWith('notifications/'))return new Response(null,{status:202});
      if(rpc.method!=='tools/call')return json({jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found'}});
      authorize(req);
      try{
        if(!db)fail('저장소를 사용할 수 없습니다.',503);
        const a=rpc.params?.arguments??{},name=rpc.params?.name;
        const result=name==='career_list_experiences'?await listExperiences(db,a.includeExcluded===true):name==='career_sync_experiences'?await syncExperiences(db,a):name==='career_update_experience'?await updateExperience(db,a):name==='career_list_jobs'?await listJobs(db,a.includeExcluded===true):name==='career_sync_jobs'?await syncJobs(db,a):name==='career_update_job'?await updateJob(db,a):fail('알 수 없는 도구입니다.');
        return reply({content:[{type:'text',text:JSON.stringify(result)}]});
      }catch(e){return reply({content:[{type:'text',text:e.status?e.message:'저장 작업에 실패했습니다. 다시 조회한 뒤 재시도하세요.'}],isError:true});}
    }
    authorize(req);
    if(url.pathname==='/api/experiences'&&req.method==='GET'){if(!db)fail('경험 저장소를 사용할 수 없습니다.',503);return json(await listExperiences(db,true));}
    if(url.pathname==='/api/experiences'&&req.method==='PATCH'){if(!db)fail('경험 저장소를 사용할 수 없습니다.',503);return json(await updateExperience(db,await body(req)));}
    if(url.pathname==='/api/jobs'&&req.method==='GET'){if(!db)fail('저장소를 사용할 수 없습니다.',503);return json(await listJobs(db,true));}
    if(url.pathname==='/api/jobs'&&req.method==='PATCH')return json(await updateJob(db,await body(req)));
    if(url.pathname==='/api/import'&&req.method==='POST')return json(await importJobs(db,await body(req)));
    if(url.pathname==='/'&&req.method==='GET')return new Response(HTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'"}});
    return json({error:'Not found'},404);
  }catch(e){return json({error:e.status?e.message:'요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.'},e.status??500);}
}};
