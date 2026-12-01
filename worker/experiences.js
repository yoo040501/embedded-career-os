const EXP_FIELDS=['repoId','repoFullName','ownerType','visibility','title','summary','contribution','tags','context','sources','checkedAt','caveats','contributionStatus'];
const EXP_EDITABLE=['title','summary','contribution','tags','context'];
const EXP_STATES=['candidate','accepted','excluded'];
function expFail(message,status=400){throw Object.assign(new Error(message),{status});}
function expText(value,max=8000){if(typeof value!=='string'||value.length>max)expFail('경험 데이터의 문자열 또는 길이가 올바르지 않습니다.');return value;}
function expTags(value){if(!Array.isArray(value)||value.length>25)expFail('기술 태그는 최대 25개입니다.');return [...new Set(value.map(v=>expText(v,80).trim()).filter(Boolean))];}
function expResearch(item){
  if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(k=>!EXP_FIELDS.includes(k)))expFail('지원하지 않는 경험 필드입니다.');
  const r={};for(const k of EXP_FIELDS)if(item[k]!==undefined)r[k]=item[k];
  r.repoId=expText(r.repoId,30);if(!/^\d+$/.test(r.repoId))expFail('GitHub 저장소 ID가 필요합니다.');
  r.repoFullName=expText(r.repoFullName,200);if(!/^[\w.-]+\/[\w.-]+$/.test(r.repoFullName))expFail('owner/repository 형식이 필요합니다.');
  if(!['personal','organization','collaboration'].includes(r.ownerType))expFail('저장소 소속을 확인하세요.');
  if(!['public','private','internal'].includes(r.visibility))expFail('저장소 공개 범위를 확인하세요.');
  for(const k of ['title','summary','contribution','context','caveats'])r[k]=expText(r[k]??'',k==='title'?250:8000);
  if(!r.title.trim())expFail('경험 제목이 필요합니다.');r.tags=expTags(r.tags??[]);
  if(typeof r.checkedAt!=='string'||!Number.isFinite(Date.parse(r.checkedAt)))expFail('원문 확인 시각이 필요합니다.');r.checkedAt=new Date(r.checkedAt).toISOString();
  if(!Array.isArray(r.sources)||!r.sources.length||r.sources.length>20)expFail('원문 근거를 1~20개 지정하세요.');
  r.sources=r.sources.map(s=>{
    if(!s||!['repository','readme','commit','pull_request'].includes(s.kind))expFail('근거 종류가 올바르지 않습니다.');
    let u;try{u=new URL(s.url);}catch{expFail('GitHub 원문 링크가 필요합니다.');}
    if(u.protocol!=='https:'||u.hostname!=='github.com'||u.username||u.password||u.port||!(u.pathname.toLowerCase()===('/'+r.repoFullName).toLowerCase()||u.pathname.toLowerCase().startsWith(('/'+r.repoFullName+'/').toLowerCase())))expFail('해당 GitHub 저장소의 원문 링크만 허용합니다.');
    if(s.kind==='commit'&&!/\/commit\/[a-f0-9]{40}$/i.test(u.pathname))expFail('커밋 원문 링크가 필요합니다.');
    if(s.kind==='pull_request'&&!/\/pull\/\d+$/.test(u.pathname))expFail('PR 원문 링크가 필요합니다.');
    return {kind:s.kind,url:u.href,label:expText(s.label??s.kind,300),author:expText(s.author??'',100)};
  });
  if(!['evidence_found','needs_review'].includes(r.contributionStatus))expFail('본인 기여 확인 상태가 필요합니다.');
  if(r.contributionStatus==='evidence_found'&&!r.sources.some(s=>['commit','pull_request'].includes(s.kind)&&s.author==='yoo040501'))expFail('본인 커밋 또는 PR 근거 없이 기여 확인으로 표시할 수 없습니다.');
  return r;
}
function expUnpack(row){return {...JSON.parse(row.research),...JSON.parse(row.overrides),id:row.id,disposition:row.disposition,note:row.note,revision:row.revision,updatedAt:row.updated_at};}
export async function listExperiences(db,includeExcluded=false){
  const rows=await db.prepare('SELECT * FROM experiences '+(includeExcluded?'':"WHERE disposition != 'excluded' ")+'ORDER BY updated_at DESC,id').all();
  const last=await db.prepare('SELECT * FROM experience_sync_runs ORDER BY completed_at DESC LIMIT 1').first();
  return {experiences:rows.results.map(expUnpack),lastSync:last?{runId:last.id,completedAt:last.completed_at,count:last.count,summary:last.summary}:null};
}
export async function syncExperiences(db,args){
  const runId=expText(args.runId,150);if(!runId.trim())expFail('회차 ID가 필요합니다.');
  if(!Array.isArray(args.experiences)||args.experiences.length>50)expFail('한 번에 최대 50개 경험을 동기화합니다.');
  const summary=expText(args.summary??'',4000),records=args.experiences.map(expResearch);
  if(new Set(records.map(r=>r.repoId)).size!==records.length)expFail('한 회차에 저장소 ID가 중복되었습니다.');
  if(await db.prepare('SELECT id FROM experience_sync_runs WHERE id=?').bind(runId).first())return listExperiences(db,true);
  const now=new Date().toISOString();
  const statements=records.map(r=>db.prepare(`INSERT INTO experiences(id,repo_id,research,overrides,disposition,note,revision,created_at,updated_at) SELECT ?,?,?,'{}','candidate','',1,?,? WHERE NOT EXISTS(SELECT 1 FROM experience_sync_runs WHERE id=?) ON CONFLICT(repo_id) DO UPDATE SET research=excluded.research,revision=experiences.revision+1,updated_at=excluded.updated_at WHERE json_extract(excluded.research,'$.checkedAt')>json_extract(experiences.research,'$.checkedAt')`).bind('github-'+r.repoId,r.repoId,JSON.stringify(r),now,now,runId));
  statements.push(db.prepare('INSERT OR IGNORE INTO experience_sync_runs(id,completed_at,count,summary) VALUES(?,?,?,?)').bind(runId,now,records.length,summary));
  await db.batch(statements);return listExperiences(db,true);
}
export async function updateExperience(db,args){
  const id=expText(args.id,80);if(!Number.isInteger(args.expectedRevision))expFail('현재 revision이 필요합니다.');
  const p=args.patch;if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>![...EXP_EDITABLE,'disposition','note'].includes(k)))expFail('지원하지 않는 경험 수정입니다.');
  if(p.disposition!==undefined&&!EXP_STATES.includes(p.disposition))expFail('경험 상태가 올바르지 않습니다.');
  const row=await db.prepare('SELECT * FROM experiences WHERE id=?').bind(id).first();if(!row)expFail('경험을 찾을 수 없습니다.',404);
  const overrides=JSON.parse(row.overrides);for(const k of EXP_EDITABLE)if(p[k]!==undefined)overrides[k]=k==='tags'?expTags(p[k]):expText(p[k],k==='title'?250:8000);
  if(p.title!==undefined&&!p.title.trim())expFail('제목을 입력하세요.');
  const note=p.note===undefined?row.note:expText(p.note,16000);
  const result=await db.prepare('UPDATE experiences SET overrides=?,disposition=?,note=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(JSON.stringify(overrides),p.disposition??row.disposition,note,new Date().toISOString(),id,args.expectedRevision).run();
  if(result.meta.changes!==1)expFail('경험이 다른 곳에서 수정되었습니다. 새로고침 후 다시 저장하세요.',409);
  return expUnpack(await db.prepare('SELECT * FROM experiences WHERE id=?').bind(id).first());
}
const experienceProperties={repoId:{type:'string'},repoFullName:{type:'string'},ownerType:{type:'string',enum:['personal','organization','collaboration']},visibility:{type:'string',enum:['public','private','internal']},title:{type:'string'},summary:{type:'string'},contribution:{type:'string'},tags:{type:'array',items:{type:'string'}},context:{type:'string'},caveats:{type:'string'},checkedAt:{type:'string'},contributionStatus:{type:'string',enum:['evidence_found','needs_review']},sources:{type:'array',items:{type:'object',required:['kind','url','label'],properties:{kind:{type:'string',enum:['repository','readme','commit','pull_request']},url:{type:'string'},label:{type:'string'},author:{type:'string'}},additionalProperties:false}}};
export const experienceTools=[
  {name:'career_list_experiences',description:'List private GitHub experience candidates, user edits, accepted/excluded state and revisions. Read includeExcluded=true before refreshing. These records are private runtime data, never commit them to source.',annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{includeExcluded:{type:'boolean'}},additionalProperties:false}},
  {name:'career_sync_experiences',description:'At the owner request, save GitHub experience candidates researched with the connected GitHub tools. Include accessible personal, organization and collaborator repositories. Read README and the owner authored commits/PRs; repository membership alone does not prove contribution. Keep overview separate from personal contribution. Only evidence_found with an owner authored commit/PR source. Describe limits and assisted learning honestly. Never include credentials or private interview notes. Stable repoId deduplicates; refresh preserves adopted/excluded states, user edits and notes. All new records are candidates. Use a unique runId, same ID only for identical retries. Read back after saving.',annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true},inputSchema:{type:'object',required:['runId','experiences'],properties:{runId:{type:'string'},summary:{type:'string'},experiences:{type:'array',maxItems:50,items:{type:'object',required:['repoId','repoFullName','ownerType','visibility','title','summary','contribution','sources','checkedAt','contributionStatus'],properties:experienceProperties,additionalProperties:false}}},additionalProperties:false}},
  {name:'career_update_experience',description:'At the owner request, edit, adopt or exclude one experience. First list and use the exact id and revision. disposition accepted makes it an experience card; candidate returns it for review; excluded hides it until explicitly restored. User edits survive research refresh. Private runtime write only.',annotations:{readOnlyHint:false,destructiveHint:false},inputSchema:{type:'object',required:['id','expectedRevision','patch'],properties:{id:{type:'string'},expectedRevision:{type:'integer'},patch:{type:'object',properties:{...Object.fromEntries(EXP_EDITABLE.map(k=>[k,experienceProperties[k]])),disposition:{type:'string',enum:EXP_STATES},note:{type:'string'}},additionalProperties:false}},additionalProperties:false}}
];
