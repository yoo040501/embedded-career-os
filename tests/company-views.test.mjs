import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
// Exercise the production UI script and its real event handlers without network writes.
function app(legacy){
  const elements=new Map(),listeners=new Map(),storage=new Map();
  if(legacy)storage.set('embedded-career-os-state-v1',JSON.stringify(legacy));
  const element=id=>{if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',hidden:false,disabled:false,classList:{add(){},remove(){},contains(){return false;}},addEventListener(type,fn){listeners.set(id+':'+type,fn);}});return elements.get(id);};
  const ctx=vm.createContext({structuredClone,URL,console,setTimeout(){},clearTimeout(){},setInterval(){},window:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},document:{getElementById:element,querySelectorAll:()=>[],addEventListener:(t,f)=>{const key='document:'+t;listeners.set(key,[...(listeners.get(key)||[]),f]);}}});
  vm.runInContext(script.replace('    initializeSync();',''),ctx);
  return {ctx,element,listeners,run:code=>vm.runInContext(code,ctx),load:jobs=>{ctx.fixture=structuredClone(jobs.map(j=>({priority:'A',location:'서울',deadline:null,posted:null,publicationState:'open',note:'',...j})));vm.runInContext('acceptJobs({jobs:fixture,lastSync:null})',ctx);}};
}
const jobs=[
  {id:'job-a',company:'기업 A',role:'의료기기 펌웨어',skills:['C','STM32'],domain:'의료기기',recommendedScore:91,status:'관심',sourceUrl:'https://example.com/a',duties:'센서 제어와 테스트',match:'STM32 제어 경험',gaps:'의료기기 검증 문서'},
  {id:'job-b',company:'기업 B',role:'Embedded Engineer',skills:['C','RTOS','Linux'],domain:'AIoT',recommendedScore:87,status:'지원예정',sourceUrl:'https://example.com/b',duties:'통신 시스템',match:'Linux 경험',gaps:'RTOS 프로젝트'}
];

test('both screens follow saved jobs, edits and exclusions without sample companies',()=>{
  const ui=app();ui.load(jobs);
  assert.match(ui.element('company-grid').innerHTML,/기업 A/);
  assert.match(ui.element('company-grid').innerHTML,/기업 B/);
  assert.doesNotMatch(ui.element('company-grid').innerHTML,/파스텍|피엠그로우|씨코드/);
  assert.match(ui.element('interview-company-select').innerHTML,/기업 A/);
  assert.match(ui.element('interview-job-context').innerHTML,/의료기기 검증 문서/);
  assert.match(ui.element('check-list').innerHTML,/센서 제어와 테스트/);
  ui.load([{...jobs[0],excluded:true},{...jobs[1],role:'수정된 직무',status:'지원완료'}]);
  assert.doesNotMatch(ui.element('company-grid').innerHTML,/기업 A/);
  assert.doesNotMatch(ui.element('interview-company-select').innerHTML,/기업 A/);
  assert.match(ui.element('company-grid').innerHTML,/수정된 직무/);
  assert.match(ui.element('interview-job-context').innerHTML,/지원완료/);
  ui.load([]);
  assert.match(ui.element('company-grid').innerHTML,/저장된 공고가 없습니다/);
  assert.doesNotMatch(ui.element('interview-job-context').innerHTML,/수정된 직무/);
});

test('company grouping aggregates counts, skills and real statuses; selections survive refresh',()=>{
  const ui=app();ui.load([...jobs,{...jobs[0],id:'job-a2',company:' 기업   A ',role:'제어 개발',skills:['FreeRTOS'],recommendedScore:80,status:'지원완료'}]);
  assert.equal(ui.run('currentCompanies().length'),2);
  assert.equal(ui.run('currentCompanies()[0].items.length'),2);
  assert.equal(ui.run('currentCompanies()[0].fit'),91);
  assert.match(ui.element('company-grid').innerHTML,/FreeRTOS/);
  ui.run('state.compareCompanies=[currentCompanies()[0].id];renderCompanies()');
  assert.match(ui.element('company-compare-table').innerHTML,/지원완료/);
  ui.load(jobs);assert.equal(ui.run('state.compareCompanies.length'),1);
  ui.element('clear-company-compare').onclick();ui.load(jobs);
  assert.equal(ui.run('state.compareCompanies.length'),0);
});

test('legacy notes and completed checks are preserved separately from current recommendations',()=>{
  const ui=app({companies:[{id:'old',name:'이전 기업',note:'소중한 비교 메모'}],notes:{'이전 기업':'면접 복기'},checks:[{id:'check-0',text:'자기소개',done:true}],selectedInterview:'이전 기업',compareCompanies:['old']});
  ui.load(jobs);
  assert.equal(ui.run('state.selectedInterview'),'기업 A');
  assert.match(ui.element('company-history-grid').innerHTML,/소중한 비교 메모/);
  assert.match(ui.element('interview-company-select').innerHTML,/이전 기업 메모/);
  assert.equal(ui.run("state.interviewChecks[companyKey('이전 기업')][0].done"),true);
  assert.equal(ui.run("state.notes['이전 기업']"),'면접 복기');
  assert.equal(ui.run('companyChecklist(state,interviewCompany(),defaultChecks)[0].done'),false);
});

test('actual checkbox handler isolates progress by company and survives exclusion/restoration',()=>{
  const ui=app();ui.load(jobs);
  for(const handler of ui.listeners.get('document:change'))handler({target:{closest:s=>s==='[data-check]'?{dataset:{check:'check-0'},checked:true}:null}});
  assert.equal(ui.run('companyChecklist(state,interviewCompany(),defaultChecks)[0].done'),true);
  ui.element('interview-company-select').value='기업 B';
  ui.listeners.get('interview-company-select:change')({target:ui.element('interview-company-select')});
  assert.equal(ui.run('companyChecklist(state,interviewCompany(),defaultChecks)[0].done'),false);
  assert.match(ui.element('check-list').innerHTML,/RTOS/);
  ui.load([{...jobs[0],excluded:true},jobs[1]]);
  assert.doesNotMatch(ui.element('company-grid').innerHTML,/기업 A/);
  assert.match(ui.element('interview-company-select').innerHTML,/이전 기업 메모/);
  ui.load(jobs);ui.run("state.selectedInterview='기업 A';renderInterview()");
  assert.equal(ui.run('companyChecklist(state,interviewCompany(),defaultChecks)[0].done'),true);
});

test('changed requirements reset only changed preparation items and escape imported content',()=>{
  const ui=app();ui.load(jobs);
  ui.run('const q=companyChecklist(state,interviewCompany(),defaultChecks).find(q=>q.id.includes("-gaps-"));state.interviewChecks[interviewCompany().key].find(s=>s.id===q.id).done=true;');
  ui.load([{...jobs[0],gaps:'새로운 검증 기준',role:'<img src=x onerror=alert(1)>',sourceUrl:'javascript:alert(1)'},jobs[1]]);
  assert.equal(ui.run('companyChecklist(state,interviewCompany(),defaultChecks).find(q=>q.id.includes("-gaps-")).done'),false);
  assert.doesNotMatch(ui.element('company-grid').innerHTML,/<img|href="javascript:/);
  assert.match(ui.element('company-grid').innerHTML,/&lt;img/);
});

test('public defaults contain no personal notes while existing browser notes remain intact',()=>{
  const fresh=app();
  assert.equal(fresh.run('defaultCompanies.every(c=>!c.note)&&defaultJobs.every(j=>!j.interview&&!j.note)'),true);
  const legacyJob={...jobs[0],interview:'비공개 준비 기록'};
  const ui=app({jobs:[legacyJob],notes:{'기업 A':'직접 작성한 메모'},companies:[{id:'saved-a',name:'기업 A',note:'개인 비교 기록'}]});
  ui.load(jobs);
  assert.equal(ui.run("state.notes['기업 A']"),'직접 작성한 메모\n\n비공개 준비 기록');
  assert.match(ui.element('company-grid').innerHTML,/개인 비교 기록/);
  assert.match(ui.element('interview-note').value,/직접 작성한 메모/);
  ui.run('preserveLegacyInterviewNotes({...state,jobs:fixture})');
  assert.equal(ui.run("state.notes['기업 A']"),'직접 작성한 메모\n\n비공개 준비 기록');
});

test('removing embedded notes does not re-import untouched examples or discard edited jobs',()=>{
  const ui=app();
  assert.equal(ui.run("changedLegacyJobs(defaultJobs.map(j=>({...j,interview:'브라우저 안의 개인 기록'}))).length"),0);
  assert.equal(ui.run("changedLegacyJobs([{...defaultJobs[0],status:'지원완료',interview:'개인 기록'}]).length"),1);
  assert.equal(ui.run("Object.hasOwn(changedLegacyJobs([{...defaultJobs[0],status:'지원완료',interview:'개인 기록'}])[0],'interview')"),false);
  assert.equal(ui.run("changedLegacyJobs([{id:'manual',company:'테스트 기업',role:'FW',interview:'개인 기록'}]).length"),1);
});

test('GitHub candidates distinguish affiliations; only adopted cards join evidence and job reuse',()=>{
  const ui=app();ui.load(jobs);
  ui.run(`githubExperiences=[{id:'github-1',repoFullName:'team/control',ownerType:'organization',title:'팀 제어',summary:'프로젝트 설명',contribution:'담당 범위 확인',tags:['C'],context:'제어',sources:[{url:'https://github.com/team/control',label:'원문'}],checkedAt:'2026-12-01',contributionStatus:'needs_review',disposition:'candidate',note:'',caveats:''},{id:'github-2',repoFullName:'me/linux',ownerType:'personal',title:'Linux 도구',summary:'내 도구',contribution:'내 작업',tags:['Linux'],context:'Linux',sources:[],checkedAt:'2026-12-01',contributionStatus:'needs_review',disposition:'accepted',note:'',caveats:''}];experienceLoaded=true;renderEvidence();`);
  assert.match(ui.element('github-experience-list').innerHTML,/팀 제어/);
  assert.match(ui.element('github-experience-list').innerHTML,/추가 확인 필요/);
  assert.doesNotMatch(ui.element('evidence-list').innerHTML,/팀 제어/);
  assert.match(ui.element('evidence-list').innerHTML,/Linux 도구/);
  ui.run("githubExperiences[0].disposition='accepted';renderEvidence()");
  assert.match(ui.element('evidence-list').innerHTML,/팀 제어/);
  assert.match(ui.element('reuse-board').innerHTML,/팀 제어/);
  ui.run("githubExperiences[0].disposition='excluded';renderEvidence()");
  assert.doesNotMatch(ui.element('evidence-list').innerHTML,/팀 제어/);
  assert.doesNotMatch(ui.element('reuse-board').innerHTML,/팀 제어/);
  ui.element('experience-state').value='all';ui.element('experience-scope').value='personal';ui.run('renderGithubExperiences()');
  assert.doesNotMatch(ui.element('github-experience-list').innerHTML,/팀 제어/);
  assert.match(ui.element('github-experience-list').innerHTML,/Linux 도구/);
});
