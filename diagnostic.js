import {readJSON} from './resources.js';
import {trackingChips,trackingSummary} from './recent-tracking.js';
import {exactShare, exactFunds, matchesFund} from './fund-match.js';
import {renderAttribution,drawdownReview,compactChart,scenario,scenarioDate,scenarioControls,mountScoreChart,latestDuration,durationSummary,amounts} from './workspace.mjs';
import {mountBonds} from './bonds.mjs';
import {mountTimeChart} from './time-navigator.js';
const workspace={shock:10,amount:null,bonds:{},edited:false,initialSection:new URLSearchParams(location.search).get('section')};
import {mountJournal} from './portfolio-journal.mjs';
import {contributions} from './tracking-display.mjs';
import {reportButtons,bindReports,portfolioReport,portfolioInterval} from './tracking-reports.mjs';
import * as diagnosticData from './diagnostic-data.js';
import {scoreTracking,scoreKinds,scoreSpark,scoreChange,changeMarkup} from './portfolio-score-tracking.mjs';
import {combinedChart,bindChartTooltips} from './detail.js';
import {projectGrade,projectRating,scoreDisplay,gradeDescription} from './ratings.js';
import {SINGLE_HOLDER_UNDISCLOSED,getInvestability,investabilityLabel,investabilityHintAttributes,concentrationDate,noHolderGe20,holderConflict,durationNote} from './screener.js';

const $=s=>document.querySelector(s),esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>typeof v==='number'&&Number.isFinite(v),num=(v,n=2)=>finite(v)?v.toFixed(n):'—',pct=v=>finite(v)?(v*100).toFixed(2)+'%':'—';
const periodNames={'1y':'近1年','2y':'近2年','3y':'近3年'},colors=['#145f9d','#c66e26','#328d80','#8a64a5','#b35666'];
let context,version=0,weekCalendar=null,calendarPromise,state={initialized:false,name:'',durationDate:null,input:'',weightMode:'equal',window:'1y',scoreWindow:'1y',scoreMetric:'R',goal:'rating',adjustId:null,demo:false,rows:[],choices:{},model:null,candidates:[],undo:[],preview:null},loaded=new Map();
const active=token=>token===version&&context?.isActive?.()!==false&&!!$('#portfolio-page');
const fundById=id=>context.byId.get(id);
const normalizeName=value=>String(value).replace(/\s/g,'').replace(/[（(][A-Ea-e]类?[）)]$/,'').replace(/[A-Ea-e]类?$/,'').toLowerCase();

export function parsePortfolioInput(input,funds,choices={}){
 const entries=[],warnings=[];let pending=null;
 const segments=String(input).split(/\r?\n/).map(line=>line.replace(/(?:#|\/\/).*$/,'')).join('\n').split(/[\n,，;；]+/).flatMap(part=>{
  const text=part.trim();return (text.match(/\b\d{6}(?:\.(?:OF|SZ|SH))?\b/gi)||[]).length>1?text.split(/\s+/):[text];
 }).filter(Boolean);
 for(const segment of segments){
  if(/^\d+(?:\.\d+)?%?$/.test(segment)&&!/^\d{6}$/.test(segment)&&pending&&pending.inputWeight===null){pending.inputWeight=Number(segment.replace('%',''));continue;}
  let term=segment,weight=null;const tail=segment.match(/^(.*?)\s+(-?\d+(?:\.\d+)?%?)$/);
  if(tail&&!/^\d{6}$/.test(tail[2])){term=tail[1].trim();weight=Number(tail[2].replace('%',''));}
  const code=term.match(/^(\d{6})(?:\.(?:OF|SZ|SH))?(?:\s|$)/i)?.[1];
  const exact=exactFunds(funds,code||term);
  const matches=exact.length?exact:funds.filter(f=>matchesFund(f,term)||normalizeName(f.name).includes(normalizeName(term)));
  const chosen=choices[term],fund=chosen?matches.find(f=>f.id===chosen):matches.length===1?matches[0]:null;
  pending={term,inputWeight:weight,fund,candidates:matches,alias:!!fund&&!!code&&code!==fund.code};entries.push(pending);
 }
 const matched=entries.filter(e=>e.fund),unique=[...new Map(matched.map(e=>[e.fund.id,e.fund])).values()];
 if(unique.length>200)warnings.push('超过200个产品：仅分析前200个，后续产品未加入。');
 const allowed=new Set(unique.slice(0,200).map(f=>f.id));
 return {entries:entries.filter(e=>!e.fund||allowed.has(e.fund.id)),unresolved:entries.filter(e=>!e.fund),duplicates:matched.length-unique.length,truncated:Math.max(0,unique.length-200),warnings};
}

export function portfolioWeights(parsed,mode='equal'){
 if(parsed.unresolved.length)throw Error('请先处理未识别或同名候选，再开始分析。');
 const entries=parsed.entries.filter(e=>e.fund);if(!entries.length)throw Error('请输入至少一只基金。');
 const map=new Map();for(const e of entries)if(!map.has(e.fund.id))map.set(e.fund.id,{fund:e.fund,weight:0});
 if(mode==='equal'){for(const row of map.values())row.weight=1/map.size;return {rows:[...map.values()],note:'按去重后的产品等权配置。'};}
 if(entries.some(e=>e.inputWeight!==null&&(!finite(e.inputWeight)||e.inputWeight<0)))throw Error('权重须为非负有限数值。');
 const supplied=entries.reduce((s,e)=>s+(e.inputWeight??0),0),missing=entries.filter(e=>e.inputWeight===null).length;
 if(missing&&supplied>=100)throw Error('仍有未填写权重的基金，而已填权重达到或超过100%。请补齐权重或改为等权。');
 const remainder=missing?(100-supplied)/missing:0,total=supplied+remainder*missing;
 if(total<=0)throw Error('组合总权重必须大于0。');
 for(const e of entries)map.get(e.fund.id).weight+=(e.inputWeight??remainder)/total;
 return {rows:[...map.values()].filter(r=>r.weight>0),note:missing?`未填写权重的${missing}项均分剩余${num(100-supplied)}%；同产品合并。`:`填写合计${num(total)}%，按填写比例归一至100%；同产品合并。`};
}

export function parsePortfolioFile(text){
 const lines=String(text).replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim()),cells=line=>{
  const out=[];let value='',quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if((c===','||c==='\t')&&!quoted){out.push(value.trim());value='';}else value+=c;}out.push(value.trim());return out;
 };
 const head=cells(lines[0]||''),codeIndex=head.findIndex(v=>/^(展示代码|基金代码|代码|code)$/i.test(v)),weightIndex=head.findIndex(v=>/^(权重|weight)/i.test(v));
 if(codeIndex>=0)return {input:lines.slice(1).map(line=>{const row=cells(line);return row[codeIndex]+(weightIndex>=0&&row[weightIndex]!==''?' '+row[weightIndex]:'');}).join('\n'),hasWeights:weightIndex>=0};
 return {input:lines.map(line=>cells(line).join(' ')).join('\n'),hasWeights:lines.some(line=>/^\s*"?\d{6}(?:\.(?:OF|SZ|SH))?"?[,\t ]+"?\d{1,3}(?:\.\d+)?%?"?\s*$/i.test(line))};
}

function demoFunds(funds){
 const complete=funds.filter(f=>['中长期纯债','短债'].includes(f.type)&&f.metrics?.['3y']?.full_window&&!f.metrics?.['3y']?.has_gaps&&finite(f.R)&&f.nav_date);
 const newest=complete.map(f=>f.nav_date).sort().at(-1),recent=complete.filter(f=>Date.parse(newest)-Date.parse(f.nav_date)<=14*86400000);
 const dates=new Map();for(const f of recent)dates.set(f.nav_date,(dates.get(f.nav_date)||0)+1);const commonDate=[...dates].sort((a,b)=>b[1]-a[1])[0]?.[0];
 const out=[];for(const group of ['纯债利率型','纯债信用型']){
  const sameDate=recent.filter(f=>f.tag_peer_group===group&&f.nav_date===commonDate),pool=(sameDate.length>=3?sameDate:recent.filter(f=>f.tag_peer_group===group)).sort((a,b)=>b.R-a.R||a.id.localeCompare(b.id));
  const high=pool.find(f=>getInvestability(f).status==='通过')||pool[0];
  const middle=[...pool].filter(f=>f.id!==high?.id).sort((a,b)=>Math.abs(a.R-50)-Math.abs(b.R-50)||a.id.localeCompare(b.id))[0];
  const low=[...pool].reverse().find(f=>f.id!==high?.id&&f.id!==middle?.id);
  out.push(...[high,middle,low].filter(Boolean));
 }return out;
}
function persist(){if(document.querySelector('.hold-dialog[open]'))return;context.setPortfolioState?.({input:state.input,weightMode:state.weightMode,window:state.window,name:state.name,durationDate:state.durationDate,demo:state.demo,choices:{...state.choices}});}
globalThis.addEventListener?.('portal-catalog-updated',()=>{version++;calendarPromise=null;weekCalendar=null;loaded.clear();state.model=null;state.candidates=[];state.preview=null});
async function getCalendar(){
 const task=calendarPromise??=readJSON('data/portfolio_calendar.json',{snapshot:context.generation});
 try{
  const calendar=await task;
  if(!Array.isArray(calendar?.weeks)||!calendar.weeks.length)throw Error('组合周历暂缺，请重新分析');
  if(task===calendarPromise)weekCalendar=calendar.weeks;
  return calendar.weeks;
 }catch(error){
  if(task===calendarPromise)calendarPromise=null;
  throw error;
 }
}
function formatted(value,unit){if(!finite(value))return '—';if(unit==='percent'||unit==='%')return pct(value);if(unit==='yuan')return num(value/1e8)+'亿元';return num(value)+(unit==='year'?'年':unit==='multiple'?'倍':'');}
function differenceMarkup(value,unit,direction='high'){
 if(!finite(value))return '—';if(Math.abs(value)<1e-12)return '<span class="pa-change">持平</span>';
 const better=direction==='low'?value<0:value>0,text=(value>0?'+':'')+(unit==='percent'||unit==='%'?num(value*100)+'pp':num(value));
 return `<span class="pa-change ${better?'pa-better':'pa-weaker'}">${text}<small>${better?'↑ 改善':'↓ 走弱'}</small></span>`;
}
function scoreBadge(f,key='R'){const grade=projectGrade(f[key]);return `<span class="pa-score grade-${grade==='未评级'?'unrated':grade}" tabindex="0" title="${esc(gradeDescription(f,key))}"><b>${scoreDisplay(f[key])}</b><small>${projectRating(f[key])}</small></span>`;}
function sectionHead(n,title,extra=''){return `<div class="pa-section-head"><h2><i>${n}</i>${title}</h2>${extra}</div>`;}
function evidenceText(value){
 if(value==null)return '';if(typeof value==='string')return value;if(Array.isArray(value))return value.map(evidenceText).filter(Boolean).join('；');
 const names={basis:'口径',method:'方法',start:'起始日期',end:'结束日期',date:'数据日期',n:'有效周数',observations:'观测数',peerCount:'同类产品数',peerGroup:'比较组',percentile:'方向调整分位',value:'数值',coveredWeight:'数据覆盖权重',reason:'说明',note:'说明',status:'状态',largestWeight:'最大单只权重',fullWindow:'完整窗口',metric_date:'指标日期',rule:'规则',source:'来源'};
 return Object.entries(value).filter(([k,v])=>names[k]&&v!=null&&typeof v!=='object').map(([k,v])=>`${names[k]}：${typeof v==='boolean'?(v?'是':'否'):k==='coveredWeight'||k==='largestWeight'?pct(v):v}`).join('；');
}
function insightCards(items,kind,empty){return (items||[]).map(item=>`<details class="pa-insight ${kind}"><summary><span>${esc(item.title)}</span><small>查看依据</small></summary><p>${esc(item.text)}</p>${item.evidence?`<p class="pa-note">${esc(evidenceText(item.evidence))}</p>`:''}</details>`).join('')||`<p class="pa-empty-note">${empty}</p>`;}

export async function mountDiagnostic(ctx){
 context=ctx;const token=++version;
 const seed=ctx.portfolioSeed,hasSeed=typeof seed==='string'||!!seed&&Object.hasOwn(seed,'input'),seedInput=seed?.demo===true?demoFunds(ctx.funds).map(f=>f.code).join('\n'):typeof seed==='string'?seed:seed?.input,seedMode=seed?.weightMode==='custom'||seed?.weightMode==='wt'?'custom':'equal',seedWindow=Object.hasOwn(periodNames,seed?.window)?seed.window:'1y';
 const seedChoices=seed?.choices&&typeof seed.choices==='object'&&!Array.isArray(seed.choices)?Object.fromEntries(Object.entries(seed.choices).filter(([,id])=>typeof id==='string')):{};
 if(!state.initialized||hasSeed&&(seedInput!==state.input||seedMode!==state.weightMode||seedWindow!==state.window||(seed?.durationDate||null)!==state.durationDate||JSON.stringify(seedChoices)!==JSON.stringify(state.choices))){
  state.input=hasSeed?String(seedInput??''):demoFunds(ctx.funds).map(f=>f.code).join('\n');state.weightMode=hasSeed?seedMode:'equal';state.window=hasSeed?seedWindow:'1y';state.demo=hasSeed?seed?.demo===true:true;state.choices=hasSeed?seedChoices:{};state.undo=[];state.preview=null;state.initialized=true;state.name=seed?.name||'';state.durationDate=seed?.durationDate||null;
 }
 $('#app').innerHTML=`<div id="portfolio-page" class="pa-page pw-page"><div class="portal-module-heading"><div><h2>投资组合跟踪分析</h2></div><div class="pro-sections" aria-label="投资组合功能"><button aria-pressed="true" type="button">组合分析</button><button id="to-monitor" type="button" aria-pressed="false">持仓监测</button></div></div>
 <section class="panel pa-input-panel" id="pw-input">
 <div class="pw-inputhead"><div><h2><i>01</i>${esc(state.name||'组合持仓')}</h2><div id="pa-input-state" aria-live="polite"></div></div><div class="pw-toolbar"><button id="pa-watch" disabled>加入监测</button><button id="pa-share">复制组合链接</button><button id="pw-edit" aria-expanded="true" aria-controls="pw-editor">收起编辑</button></div></div>
 <div class="pw-editor-layout">
 <div class="pw-editarea" id="pw-editor"><div class="pw-blockhead"><h3>输入持仓</h3><button id="pa-clear" class="pa-text-button">清空</button></div><label class="pa-label" for="pa-input">基金名称或代码 <small>每行一只，可附权重</small></label><textarea id="pa-input" rows="7" spellcheck="false" placeholder="例如 460008 60%&#10;006169 40%">${esc(state.input)}</textarea><div id="pw-match-status" role="status"></div><div class="pw-toolbar"><button id="pa-import">导入 CSV / 文本</button><input id="pa-file" type="file" accept=".csv,.txt,.tsv" hidden><button id="pa-from-pk">从对比导入</button></div><div class="pw-toolbar"><button id="pa-demo" class="pa-text-button">载入演示</button>${ctx.hasPreviousPortfolio?'<button id="pa-restore">恢复导入前组合</button>':''}</div><div id="pa-resolve"></div></div>
 <div class="pw-holdings-editor"><div class="pw-blockhead"><h3>持仓明细</h3><label class="pw-mode">权重方式 <select id="pa-weight-mode"><option value="equal" ${state.weightMode==='equal'?'selected':''}>等权</option><option value="custom" ${state.weightMode==='custom'?'selected':''}>自定义权重</option></select></label></div><div class="pw-entry-head"><span>基金产品</span><span>类型</span><span>权重</span></div><div id="pw-entries" class="pw-entrygrid"></div><div class="pw-inputbottom"><button id="pw-equal" class="pa-text-button">恢复等权</button><span id="pw-weight-total"></span></div></div></div>
 <div class="pw-applybar"><span id="pw-edit-status" role="status"></span><button id="pa-run" class="primary">应用组合</button></div></section>
 <div id="pa-results" aria-live="off"></div></div>`;
 const watchButton=$('#pa-watch');
 function monitorApplied(preview){
   if(!state.model||workspace.edited||!state.rows.length){
     if(preview){ctx.navigate('monitor');ctx.toast('已打开保存的监测组合。新持仓请先应用组合。');return;}
     return ctx.toast('请先应用当前持仓。');
   }
   ctx.monitor({preview,name:state.name||(state.demo?'纯债分析组合':'我的组合'),
      rows:state.rows.map(r=>({id:r.fund.id,code:r.fund.code,weight:r.weight}))});
 }
 $('#to-monitor').onclick=()=>monitorApplied(true);
 watchButton.onclick=()=>monitorApplied(false);
 const editor=$('.pw-editarea'), edit=$('#pw-edit');
 function toggleEditor(open){editor.hidden=!open;editor.parentElement.classList.toggle('is-collapsed',!open);edit.setAttribute('aria-expanded',String(open));edit.textContent=open?'收起编辑':'编辑持仓';if(open)$('#pa-input').focus();}
 edit.onclick=()=>toggleEditor(editor.hidden);
 $('#pw-equal').onclick=()=>{const parsed=parsePortfolioInput(state.input,context.funds,state.choices);state.input=parsed.entries.map(x=>x.fund?.code||x.term).join('\n');state.weightMode='equal';state.demo=false;state.choices={};syncInput();if(window.bondPortfolioView){workspace.edited=true;reviewInput();}else analyze();};

 if($('#pa-restore'))$('#pa-restore').onclick=()=>context.restorePortfolio?.();
 $('#pa-input').oninput=e=>{state.input=e.target.value;workspace.edited=true;state.demo=false;state.choices={};reviewInput(true);persist();};
 $('#pa-input').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();analyze();}};
 $('#pa-weight-mode').onchange=e=>{state.weightMode=e.target.value;workspace.edited=true;state.demo=false;persist();reviewInput();};$('#pa-run').onclick=()=>analyze();
 $('#pa-demo').onclick=()=>{state.input=demoFunds(context.funds).map(f=>f.code).join('\n');state.weightMode='equal';state.demo=true;state.choices={};state.undo=[];syncInput();if(window.bondPortfolioView){workspace.edited=true;reviewInput();}else analyze();};
 $('#pa-from-pk').onclick=()=>{if(!context.basket.size)return context.toast('请先选择对比基金。');state.input=[...context.basket].map(id=>fundById(id)?.code).filter(Boolean).join('\n');state.weightMode='equal';state.demo=false;state.choices={};syncInput();if(window.bondPortfolioView){workspace.edited=true;reviewInput();}else analyze();};
 $('#pa-clear').onclick=()=>{if(window.bondPortfolioView){state.input='';state.demo=false;state.choices={};workspace.edited=true;syncInput();reviewInput();return;}version++;setLoading(false);state.input='';state.rows=[];state.model=null;state.preview=null;state.demo=false;state.choices={};syncInput();reviewInput();$('#pa-results').innerHTML='<section class="panel empty">输入持仓后开始分析，也可以载入演示组合。</section>';};
 $('#pa-import').onclick=()=>$('#pa-file').click();$('#pa-file').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;const fileToken=version,text=await file.text();if(!active(fileToken))return;const imported=parsePortfolioFile(text);state.input=imported.input;workspace.edited=true;if(imported.hasWeights)state.weightMode='custom';state.demo=false;state.choices={};syncInput();reviewInput();context.toast('已读取文件，请核验后点击分析组合。');};
 $('#pa-share').onclick=async()=>{persist();try{await navigator.clipboard.writeText(location.href);context.toast('已复制分享链接，保留代码与权重。');}catch{context.toast('请复制浏览器地址，当前地址已包含组合状态。');}};
 window.bondPortfolioView?.mountPortfolio(ctx,{
  snapshot:()=>({input:state.input,weightMode:state.weightMode,demo:state.demo,choices:{...state.choices},undo:[...state.undo],rows:state.rows,model:state.model,preview:state.preview,weightNote:state.weightNote,edited:workspace.edited,startVersion:version}),
  restore:draft=>{
   const {edited,startVersion,...values}=draft,submitted=version!==startVersion;
   if(submitted){version++;setLoading(false);}
   Object.assign(state,values);workspace.edited=edited;syncInput();reviewInput();
   if(submitted&&state.model)renderResults();
  }
 });
 $('#pa-share')?.before(watchButton);
 reviewInput();await analyze();
}
function syncInput(){if($('#pa-input'))$('#pa-input').value=state.input;if($('#pa-weight-mode'))$('#pa-weight-mode').value=state.weightMode;persist();}
function holdingType(fund){
 const term=fund.type==='中长期纯债'?'中长期':fund.type;
 const style={'利率型':'利率','信用型':'信用'}[fund.style];
 return ['中长期纯债','短债'].includes(fund.type)&&style?term+'-'+style:term;
}
function reviewInput(detectWeights=false){
 if($('#pa-watch'))$('#pa-watch').disabled=workspace.edited||!state.model;
 const parsed=parsePortfolioInput(state.input,context.funds,state.choices),unique=new Set(parsed.entries.filter(e=>e.fund).map(e=>e.fund.id));

 if(detectWeights && parsed.entries.some(e=>e.inputWeight!==null))$('#pa-weight-mode').value=state.weightMode='custom';
 let weights;try{weights=portfolioWeights(parsed,state.weightMode).rows;}catch{weights=[];}
 const weighted=new Map(weights.map(r=>[r.fund.id,r.weight]));
 $('#pa-input-state').innerHTML=`<span class="pw-pill">${state.demo?'演示组合':'自选组合'}</span><span>${unique.size} 只基金</span><span>·</span><span>${state.weightMode==='equal'?'等权持有':'自定义权重'}</span>${parsed.duplicates?`<span>合并 ${parsed.duplicates} 项关联份额</span>`:''}`;
 $('#pw-entries').innerHTML=parsed.entries.map((e,i)=>e.fund?`<label class="pw-entry"><span><b>${esc(e.fund.name)}</b><small>${esc(e.fund.code)}</small></span><span class="pw-entry-type">${esc(holdingType(e.fund))}</span><span class="pw-weight"><input data-entry="${i}" type="number" step="any" min="0" aria-label="${esc(e.fund.name)}权重" placeholder="${finite(weighted.get(e.fund.id))?num(weighted.get(e.fund.id)*100):'均分'}" value="${state.weightMode==='custom' && e.inputWeight!==null?e.inputWeight:''}"><i>%</i></span></label>`:'').join('');
 $('#pw-match-status').textContent=unique.size?'已识别 '+unique.size+' 只基金'+(parsed.unresolved.length?' · '+parsed.unresolved.length+' 项待确认':''):'输入基金后显示持仓名单';
 $('#pw-weight-total').innerHTML=weights.length?'权重合计 <b>'+pct(weights.reduce((sum,row)=>sum+row.weight,0))+'</b>':'';
 const total=parsed.entries.reduce((v,e)=>v+(e.inputWeight??0),0);
 const adjusted=state.weightMode==='custom'&&weights.length&&parsed.entries.every(e=>e.inputWeight!==null)&&Math.abs(total-100)>.001;
 const note=adjusted?'填写合计 '+num(total)+'%，实际持仓按比例折算至 100%。':'';
 $('#pw-edit-status').textContent=[note,workspace.edited?'点击“应用组合”更新分析。':''].filter(Boolean).join(' ');
 for(const box of document.querySelectorAll('[data-entry]'))box.onchange=()=>{
   if(!box.validity.valid){box.reportValidity();return;}
   const index=+box.dataset.entry,oldMode=state.weightMode;
   state.input=parsed.entries.map((x,j)=>{const v=j===index?(box.value===''?null:Number(box.value)):(oldMode==='equal'?null:x.inputWeight);return (x.fund?.code||x.term)+(v===null?'':' '+v+'%');}).join('\n');
   state.weightMode='custom';state.demo=false;state.choices={};workspace.edited=true;syncInput();reviewInput();
 };
 $('#pa-resolve').innerHTML=parsed.unresolved.map((entry,i)=>`<div class="pa-unresolved"><b>${esc(entry.term)}</b><span>${entry.candidates.length?'存在多个匹配，请选择':'未识别，请检查代码或名称'}</span>${entry.candidates.slice(0,12).map(f=>`<button data-resolve-index="${i}" data-resolve-id="${esc(f.id)}">${esc(f.name)} <small>${f.code} · ${esc(f.type)}</small></button>`).join('')}${entry.candidates.length>12?'<small>匹配较多，请补充名称或使用代码。</small>':''}</div>`).join('');
 document.querySelectorAll('[data-resolve-id]').forEach(button=>button.onclick=()=>{const entry=parsed.unresolved[+button.dataset.resolveIndex];state.choices[entry.term]=button.dataset.resolveId;reviewInput();persist();});return parsed;
}
async function loadMany(ids,token,label='读取基金资料'){
 const unique=[...new Set(ids)],out=new Map(),todo=[];
 for(const id of unique){
   if(loaded.has(id)){
     const fund=loaded.get(id);
     loaded.delete(id);loaded.set(id,fund);out.set(id,fund);
   }else todo.push(id);
 }
 const chunk=todo.length<10?1:Math.min(16,Math.ceil(todo.length/3));
 let next=0;
 async function worker(){
   while(next<todo.length&&active(token)){
     const part=todo.slice(next,next+chunk);next+=chunk;
     const funds=part.length===1?[await context.load(part[0])]:await context.loadBatch(part);
     if(!active(token))return;
     for(const f of funds){
       if(loaded.size>=200)loaded.delete(loaded.keys().next().value);
       loaded.set(f.id,f);out.set(f.id,f);
     }
     const progress=$('#pa-loading');
     if(progress)progress.textContent=label+' '+out.size+' / '+unique.length;
   }
 }
 await Promise.all(Array.from({length:Math.min(chunk>1?3:6,todo.length)},worker));
 return out;
}
function setLoading(value){if($('#pa-watch'))$('#pa-watch').disabled=value||!state.model||workspace.edited;const root=$('#portfolio-page');if(root){root.dataset.loading=String(value);root.setAttribute('aria-busy',String(value));}}
function buildModel(funds,weights){
 const model=diagnosticData.buildPortfolioDiagnostic(funds,weights,context.funds,{window:state.window,goal:state.goal,admission:getInvestability,candidateFunds:state.candidates,weekCalendar,durationDate:state.durationDate,signalCutoff:context.asOf});
 model.durationBase=model.exposures.duration;
 model.exposures.duration=latestDuration(model.durationBase,funds,state.durationDate);
 return model;
}
async function verifyCandidates(pending,token){
 try{
  const {funds,missing}=await readJSON('api/portfolio/candidates?ids='+pending.join(','),{retain:true,snapshot:context.generation});
  if(!active(token))return;
  state.candidates=funds;
  const holdings=state.rows.filter(r=>r.weight>0);
  Object.assign(state.model,diagnosticData.replacementCandidates(holdings,context.funds,funds,getInvestability,state.goal));
  renderCandidates();
  if(missing.length)context.toast(missing.length+' 只候选资料暂缺');
 }catch(error){
  if(!active(token))return;
  const section=$('#pa-candidate-content')||$('.pa-candidate-list');
  if(!section){context.toast('候选资料读取失败，请重新分析');return}
  section.innerHTML='<div role="status">候选资料读取失败 <button type="button">重试</button></div>';
  section.querySelector('button').onclick=e=>{e.currentTarget.disabled=true;verifyCandidates(pending,token)};
 }
}
async function analyze(){
 const token=++version;workspace.edited=false;state.model=null;setLoading(true);let weighted;try{weighted=portfolioWeights(reviewInput(),state.weightMode);}catch(error){if(window.bondPortfolioView?.editError(error.message)){setLoading(false);return;}$('#pa-results').innerHTML=`<section class="panel pa-input-error" role="status">${esc(error.message)}</section>`;setLoading(false);return;}
 state.rows=weighted.rows;state.weightNote=weighted.note;state.preview=null;persist();$('#pa-results').innerHTML='<section class="panel empty" id="pa-loading" aria-live="polite">正在读取持仓与共同历史…</section>';
 try{const [map]=await Promise.all([loadMany(state.rows.map(r=>r.fund.id),token),getCalendar()]);if(!active(token))return;state.rows=state.rows.map(r=>({...r,fund:map.get(r.fund.id)}));state.candidates=[];state.model=buildModel(state.rows.map(r=>r.fund),state.rows.map(r=>r.weight));renderResults();$('#pa-watch').disabled=false;window.bondPortfolioView?.holdingsApplied(state.rows,state,holdingType);if(window.bondPortfolioView)persist();const pending=state.model.pendingCandidateIds||[];if(pending.length)await verifyCandidates(pending,token);}
 catch(error){if(active(token)){window.bondPortfolioView?.editError(error.message);$('#pa-results').innerHTML=`<section class="panel pa-input-error">${esc(error.message)}</section>`;}}finally{if(active(token))setLoading(false);}
}
function distribution(rows,key,weight=true){const map=new Map();for(const r of rows){const name=key(r.fund);map.set(name,(map.get(name)||0)+(weight?r.weight:1));}return [...map].map(([name,value])=>({name,value}));}
function distributionStrip(title,items,byCount=false){
 const total=byCount?state.rows.length:1;
 const rows=items.map(({name,value})=>{
  const grade=byCount?' grade-'+(name==='未评级'?'unrated':name):'';
  const tone=byCount?'var(--grade-color)':({'纯债利率型':'#3674a2','纯债信用型':'#77a59d','一级债基':'#a17e48'}[name]||'#8394a6');
  return {name,value,grade,tone,label:byCount?value+' 只':pct(value)};
 });
 return `<section class="allocation-strip"><h3>${title}</h3><div class="allocation-track" aria-hidden="true">${rows.map(r=>`<i class="${r.grade}" style="background:${r.tone};width:${100*r.value/total}%"></i>`).join('')}</div><ul>${rows.map(r=>`<li class="${r.grade}"><i style="background:${r.tone}"></i>${esc(r.name)} <b>${r.label}</b></li>`).join('')}</ul></section>`;
}
function companyBars(companies){
 const bars=items=>items.map(item=>`<div class="pa-bar-row"><span>${esc(item.name)}</span><div aria-hidden="true"><i style="width:${Math.min(100,100*item.weight)}%"></i></div><b>${pct(item.weight)}</b></div>`).join('');
 return bars(companies.slice(0,7))+(companies.length>7?`<details><summary>其余 ${companies.length-7} 家</summary>${bars(companies.slice(7))}</details>`:'');
}
function structureMetrics(m,largest,top3,highWeight){
 const {duration,leverage}=m.exposures;
 const metrics=[['最大单只权重',pct(largest)],['前三只权重',pct(top3)],['A档持仓权重',pct(highWeight)],[finite(duration.value)?'组合加权久期':'已覆盖持仓久期贡献',formatted(duration.value??duration.contribution,'year'),duration.knownProducts+'/'+duration.totalProducts+' 只 · 权重覆盖 '+pct(duration.coveredWeight)],['加权资产杠杆',formatted(leverage.value,'multiple')]];
 return `<div class="structure-overview"><div class="pa-structure-stats">${metrics.map(([label,value,note])=>`<div><span>${label}</span><strong>${value}</strong>${note?`<small>${note}</small>`:''}</div>`).join('')}</div>
 <div class="structure-basis">${durationControls(duration)}<span>杠杆权重覆盖 <b>${pct(leverage.coveredWeight)}</b></span></div></div>`;
}
function structureOverview(m,rows,largest,top3,highWeight){
 const grades=distribution(rows,f=>projectGrade(f.R),false).sort((a,b)=>a.name.localeCompare(b.name,'en'));
 const companies=m.concentration.companies;
 const scoreRows=m.weightedScores||[];
 const scoresOpen=$('.pa-structure .allocation-scores')?.open;
 return `${structureMetrics(m,largest,top3,highWeight)}
 <div class="pa-distributions"><article class="allocation-mix">
 ${distributionStrip('持仓分类 · 权重',distribution(rows,f=>f.tag_peer_group||'未归组'))}
 ${distributionStrip('综合评级分布',grades,true)}
 <details class="allocation-scores" ${scoresOpen?'open':''}><summary>加权平均评分</summary><div>${scoreRows.map(s=>`<div><span>${({R:'综合 R',P:'收益 P',Q:'风险 Q'})[s.key]}</span><b>${num(s.value,1)}</b><small>覆盖 ${pct(s.coveredWeight)}</small></div>`).join('')}</div></details></article>
 <article class="allocation-companies"><div class="allocation-caption"><h3>基金公司配置</h3><small>持仓权重</small></div>${companyBars(companies)}</article></div>`;
}
function performanceMetrics(p){
 const row=m=>`<tr><th scope="row">${esc(m.label)}</th><td><b>${formatted(m.value,m.unit)}</b></td><td>${formatted(m.benchmark,m.unit)}</td><td>${differenceMarkup(m.difference,m.unit,m.direction)}</td></tr>`;
 const weekly=p.metrics?.find(m=>m.key==='excessWin');
 return `<div class="pw-perf-card"><table class="pw-perf-table" aria-label="组合与基准绩效比较"><thead><tr><th>指标</th><th>组合</th><th>基准</th><th>差值</th></tr></thead><tbody>${p.metrics.filter(m=>m.key!=='excessWin').map(row).join('')}</tbody></table>
 ${weekly?`<div class="pw-weekwin"><span>超额周胜率</span><b>${pct(weekly.value)}</b><small>${p.wins} / ${p.comparableWeeks} 周</small></div>`:''}
 <div class="pw-perf-date"><span>${esc(p.start||'—')} 至 ${esc(p.end||'—')}</span><span>${p.n} 个有效周</span></div></div>`;
}
function performanceBlock(p){
 return `<div class="pa-performance-layout"><div class="pa-chart-scroll" data-hide-chart-dates><div data-history-chart>${p.path.length<2?`<p class="empty">${esc(p.reason||'缺少共同周净值。')}</p>`:''}</div></div><aside class="pw-performance-side"></aside></div>`;
}
function portfolioNotices(m){
 const notices=[];
 const anomaly=m.checks?.find(x=>x.id==='portfolio-anomalies');
 if(anomaly)notices.push('周收益超过±3%：'+anomaly.text);
 if(state.rows.some(r=>r.fund.amortized===1))notices.push('含摊余成本估值产品');
 return notices.length?'<div class="pa-product-notices">'+notices.map(text=>'<span>'+esc(text)+'</span>').join('')+'</div>':'';
}
function renderResults(){
 if(context.isActive?.()===false||!$('#pa-results')||!state.model)return;const m=state.model,rows=state.rows;
 const highWeight=rows.filter(r=>finite(r.fund.R)&&r.fund.R>=80).reduce((s,r)=>s+r.weight,0),top3=[...rows].sort((a,b)=>b.weight-a.weight).slice(0,3).reduce((s,r)=>s+r.weight,0),largest=Math.max(...rows.map(r=>r.weight));
 const scored=rows.filter(r=>finite(r.fund.R)).length;
 const tracking=scoreTracking(rows,state.scoreWindow);
 const drawOpen=$('#pw-history .pw-draw')?.open||false;
 const jumpItems=[['history','历史收益与风险'],['scores','评分跟踪'],['contribution','收益与波动贡献'],['structure','持仓结构'],['bonds','券种与重仓券'],['scenario','利率情景'],['adjust','调仓建议']];
 const nav='<nav class="v3-detailnav pw-jumps" aria-label="组合分析栏目">'+jumpItems.map(([id,title])=>`<a href="#pw-${id}" data-jump="${id}">${title}</a>`).join('')+'</nav>';
 $('#pa-results').innerHTML=`${nav}<section class="panel pa-performance" id="pw-history">${sectionHead('02','历史收益与风险',`<div class="rangechips">${Object.entries(periodNames).map(([key,label])=>`<button data-pa-window="${key}" class="${state.window===key?'active':''}" aria-pressed="${state.window===key}">${label}</button>`).join('')}</div>`)}<p class="pa-method-line">初始权重买入后持有，权重随净值自然漂移 · 同类基准按初始持仓权重合成</p>${performanceBlock(m.performance)}${portfolioNotices(m)}</section>
 ${trackingPanel(tracking)}
 <section class="panel pa-attribution" id="pw-contribution" aria-label="收益与波动贡献">${sectionHead('04','收益与波动贡献')}<div data-attribution></div></section>
 <section class="panel pa-structure" id="pw-structure">${sectionHead('05','持仓结构与风险暴露',`<span class="pa-note">${rows.length} 只基金 · ${scored} 只已评分</span>`)}${structureOverview(m,rows,largest,top3,highWeight)}<div class="pw-bondpane" id="pw-bonds" aria-live="polite">正在读取季度披露…</div></section>
 <section class="panel" id="pw-scenario">${sectionHead('06','利率变动情景测算',scenarioDate(m.exposures.duration))}${scenarioControls(workspace.shock,workspace.amount)}<div data-scenario>${scenario(m.exposures.duration,rows,workspace.shock,workspace.amount)}</div></section>
 <section class="panel pa-adjust" id="pw-adjust">${sectionHead('07','调仓建议',`<div class="pa-adjust-controls">${adjustmentPicker(m.replacements||[])}<label class="pa-goal">观察目标<select id="pa-goal"><option value="rating" ${state.goal==='rating'?'selected':''}>改善低评级持仓</option><option value="eligibility" ${state.goal==='eligibility'?'selected':''}>满足可投条件</option><option value="volatility" ${state.goal==='volatility'?'selected':''}>降低历史波动</option></select></label></div>`)}<div class="pa-candidate-list">${replacementCards(m.replacements||[])}</div><div id="pa-preview"></div>${state.undo.length?'<button id="pa-undo">撤销上次草案调整</button>':''}</section>
 ${reportButtons('组合跟踪报告')}<footer class="pa-export"><button id="pa-export-csv">导出持仓明细 CSV</button><button id="pa-export-text">导出分析文本</button></footer>`;
 const journal=mountJournal($('#portfolio-journal'),{rows,holdingsHost:$('#pa-results .pa-holdings'),calendar:weekCalendar,name:state.name||(state.demo?'演示组合':'我的组合'),load:id=>loaded.get(id)||context.load(id),toast:context.toast,onName:name=>{state.name=name;persist();window.bondPortfolioView?.holdingsApplied(rows,state,holdingType);},onRestore:(funds,name)=>{state.name=name;state.demo=false;state.choices={};state.weightMode='custom';state.input=funds.map(f=>f.code+' '+(f.weight*100).toFixed(8)+'%').join('\n');syncInput();analyze();}});
 const panel=$('[data-attribution]'),chartHost=$('[data-history-chart]'),side=$('.pw-performance-side'),full=m.performance;
 let interval=full,selectedRange=null;
 const paintContributions=()=>renderAttribution(panel,rows,interval,full);
 const updateHistory=(plot,start,end)=>{
   selectedRange=start===full.start&&end===full.end?null:[start,end];
   interval=portfolioInterval(rows,full,selectedRange);
   const wasOpen=side.querySelector('.pw-draw')?.open??drawOpen;
   side.innerHTML=performanceMetrics(interval)+drawdownReview(rows,interval,wasOpen);
   const lines=full.series.map((s,i)=>({...s,color:s.color||colors[i],points:interval.path.map(p=>[p.date,i===0?p.value:p.benchmark])}));
   plot.innerHTML=combinedChart(lines,{title:'组合与同类基准 · 收益和回撤',height:290,excessChoices:[{name:'当前组合',fundPoints:lines[0].points,benchmarkPoints:lines[1].points,benchmarkName:'类别加权同类平均'}]});
   compactChart(plot.querySelector('.v3-chart'),side.querySelector('.pw-draw'),interval.path);
   bindChartTooltips(plot);paintContributions();
 };
 // A score selector or duration date redraw keeps the active performance interval.
 const rangeKey=state.window+'|'+full.start+'|'+full.end+'|'+rows.map(r=>r.fund.id+':'+r.weight).join(',');
 const saved=workspace.rangeKey===rangeKey?workspace.range:null;
 workspace.rangeKey=rangeKey;workspace.range=null;
 if(full.path.length>1){
   const dates=full.path.map(p=>p.date);
   mountTimeChart(chartHost,{dates,points:full.series[0].points,key:rangeKey,draw:updateHistory});
   chartHost.addEventListener('chart-range-change',()=>{workspace.range=selectedRange;});
   if(saved){
     const sliders=chartHost.querySelectorAll('input[type=range]');
     [1,0].forEach(i=>{const index=dates.indexOf(saved[i]);if(index>=0&&sliders[i]){sliders[i].value=index;sliders[i].dispatchEvent(new Event('input'));}});
   }
 }else{side.innerHTML=performanceMetrics(full);paintContributions();}
 bindReports($('#pa-results'),async()=>{
   const report=portfolioReport(rows,m,state.name||(state.demo?'演示组合':'我的组合'),await journal(),selectedRange);
   const e=m.exposures.duration,ds=report.sections.find(s=>s.title==='组合久期');
   ds.head[1]=finite(e.value)?'组合加权久期（年）':'已覆盖久期贡献（年）';ds.rows[0][1]=e.value??e.contribution;
   ds.head.push('久期来源');ds.rows[0].push(durationSummary(e));
   const cs=report.sections.find(s=>s.title==='收益与波动贡献');
   cs.head=[...cs.head,'组合超额贡献'];cs.rows=amounts(rows,interval,full).map((r,i)=>[...cs.rows[i],r.excess]);cs.formats={...cs.formats,7:'%'};
   return report;
 });
 panel.onclick=event=>{const fund=event.target.closest('[data-attr-fund]');if(fund)context.open(fund.dataset.attrFund);};
 $('#pa-preview').addEventListener('click',e=>{const b=e.target.closest('[data-attr-fund]');if(b)context.open(b.dataset.attrFund);});
 const sectionNav=$('.pw-jumps');
 window.bondWorkspace?.sectionNav(sectionNav);
 const targets=jumpItems.map(([id])=>$('#pw-'+id)),links=[...sectionNav.querySelectorAll('[data-jump]')];
 const light=id=>{
   const link=links.find(a=>a.dataset.jump===id);
   if(!link||link.getAttribute('aria-current')==='location')return;
   links.forEach(a=>a.removeAttribute('aria-current'));link.setAttribute('aria-current','location');
   const navBox=sectionNav.getBoundingClientRect(),box=link.getBoundingClientRect();
   if(box.left<navBox.left||box.right>navBox.right)sectionNav.scrollLeft+=box.left-navBox.left-16;
 };
 sectionNav.onclick=e=>{const link=e.target.closest('[data-jump]');if(!link)return;e.preventDefault();light(link.dataset.jump);$('#pw-'+link.dataset.jump).scrollIntoView({block:'start'});};
 workspace.navEvents?.abort();
 const events=new AbortController();workspace.navEvents=events;
 let frame=0;
 const locate=()=>{
   frame=0;
   if(!sectionNav.isConnected){events.abort();return;}
   const stickyTop=window.bondWorkspace ? parseFloat(getComputedStyle(sectionNav).top)||0 : document.querySelector('.portal-nav').offsetHeight;
   const top=stickyTop+sectionNav.offsetHeight+18;
   const active=targets.filter(target=>target.getBoundingClientRect().top<=top).at(-1)||targets[0];
   light(active.id.slice(3));
 };
 const onScroll=()=>{if(!frame)frame=requestAnimationFrame(locate);};
 window.addEventListener('scroll',onScroll,{passive:true,signal:events.signal});
 window.addEventListener('resize',onScroll,{signal:events.signal});
 if(window.scrollY)onScroll();else links[0]?.setAttribute('aria-current','location');
 const bondPane=$('#pw-bonds');
 mountBonds(bondPane,rows,context.asOf,workspace.bonds).then(()=>{
   if(workspace.initialSection==='bonds' && bondPane.isConnected){workspace.initialSection=null;bondPane.scrollIntoView({block:'start'});light('bonds');}
 });
 const scene=$('[data-scenario]');
 const shockBox=$('[data-shock-input]'),capitalBox=$('[data-capital-input]');
 const paintScenario=()=>{scene.innerHTML=scenario(m.exposures.duration,rows,workspace.shock,workspace.amount);};
 shockBox.oninput=()=>{workspace.shock=finite(shockBox.valueAsNumber)?shockBox.valueAsNumber:null;paintScenario();};
 capitalBox.oninput=()=>{workspace.amount=capitalBox.validity.valid&&finite(capitalBox.valueAsNumber)?capitalBox.valueAsNumber:null;capitalBox.setAttribute('aria-invalid',String(!capitalBox.validity.valid));paintScenario();};
 scene.onclick=e=>{const b=e.target.closest('[data-shock]');if(!b)return;workspace.shock=Number(b.dataset.shock);shockBox.value=workspace.shock;paintScenario();scene.querySelector('[data-shock][aria-pressed=true]')?.focus({preventScroll:true});};
 function bindDuration(){
   const here=$('#pa-duration-date'),there=$('#pw-scenario [data-scenario-date]');
   const change=(value,fromScenario)=>{
     state.durationDate=value===m.exposures.duration.dates[0]?null:value;
     persist();
     const next=latestDuration(m.durationBase,rows.map(r=>r.fund),state.durationDate);
     m.exposures.duration=next;
     $('.pa-structure .structure-overview').outerHTML=structureMetrics(m,largest,top3,highWeight);
     there.closest('label').outerHTML=scenarioDate(next);
     paintScenario();bindDuration();
     $(fromScenario?'#pw-scenario [data-scenario-date]':'#pa-duration-date')?.focus({preventScroll:true});
   };
   here.onchange=e=>change(e.target.value,false);
   there.onchange=e=>change(e.target.value,true);
   const full=$('#pa-duration-full');
   if(full)full.onclick=()=>change(m.exposures.duration.fullCoverageDate,false);
 }
 bindDuration();
 mountTrackingPlot(tracking);
 bindChartTooltips($('#pa-results'));bindResults(tracking);
}
function durationControls(e){
 const dates=e.dates.slice(0,250);if(e.date&&!dates.includes(e.date))dates.push(e.date);
 return `<label>久期观察日 <select id="pa-duration-date" aria-label="组合久期估计日">${dates.map(d=>`<option value="${d}" ${e.date===d?'selected':''}>${d===dates[0]?'最新 · ':''}${d}</option>`).join('')||'<option>无有效估计</option>'}</select></label>
 <span title="按观察日依次取同日高频、此前最近高频及当时已披露的公告久期">${esc(durationSummary(e))}</span>

 ${e.fullCoverageDate&&e.fullCoverageDate!==e.date?`<button id="pa-duration-full" class="pa-text-button">最近同日完整覆盖 ${e.fullCoverageDate}</button>`:''}`;
}
function mountTrackingPlot(history){
 workspace.scoreObserver?.disconnect();
 workspace.scoreObserver=mountScoreChart($('.pa-tracking-chart'),history);
}
function trackingCards(history){
 return Object.entries(scoreKinds).map(([key,kind])=>{const points=history.series[key],value=points.at(-1)?.[1],coverage=history.coverage[key].at(-1)?.[1]||0;const observed=points.map(p=>p[1]).filter(finite);const range=observed.length?num(Math.min(...observed),1)+'–'+num(Math.max(...observed),1):'—';return `<article style="--tracking-color:${kind.color}"><span>${kind.label}</span><div><strong>${num(value,1)}</strong>${changeMarkup(scoreChange(points))}</div><small class="pw-score-range">区间范围 <b>${range}</b></small><small>覆盖权重 ${pct(coverage)}</small></article>`;}).join('');
}
function trackingPanel(history){
 const latest=history.dates.at(-1);
 return `<section class="panel pa-score-tracking" id="pw-scores">${sectionHead('03','组合评分跟踪',`<div class="rangechips">${[['3m','近3个月'],['1y','近1年'],['all','全部']].map(([key,label])=>`<button data-pa-score-window="${key}" aria-pressed="${state.scoreWindow===key}" class="${state.scoreWindow===key?'active':''}">${label}</button>`).join('')}</div>`)}<p class="pa-tracking-caption">当前持仓与当前权重加权 · 评分截至 ${esc(latest||'—')}</p><div class="pa-tracking-layout"><div class="pa-tracking-cards">${trackingCards(history)}</div><div class="pa-tracking-chart"></div></div>${trackingSummary(state.rows)}${holdingsTable(history)}<details class="pw-journal"><summary>持仓档案与跟踪记录</summary><section class="track-panel" id="portfolio-journal" aria-label="持仓档案"></section></details></section>`;
}
function holdingsTable(tracking){return `<details class="pa-holdings" open><summary>持仓明细 <small>按综合分排序</small></summary><div class="pa-table-scroll"><table><thead><tr><th>基金 / 展示份额</th><th>权重</th><th>综合 R</th><th>收益 P</th><th>风险 Q</th><th>近1年超额周胜率</th><th>近1年波动</th><th>近5年回撤</th><th>净资产 / 亿</th><th class="pa-score-history-head">评分走势<select id="pa-score-metric" aria-label="持仓评分走势指标">${Object.entries(scoreKinds).map(([k,s])=>`<option value="${k}" ${state.scoreMetric===k?'selected':''}>${s.label}</option>`).join('')}</select></th><th>可投</th><th>操作</th></tr></thead><tbody>${[...state.rows].sort((a,b)=>(b.fund.R??-Infinity)-(a.fund.R??-Infinity)||a.fund.id.localeCompare(b.fund.id)).map(({fund:f,weight})=>`<tr><td><button data-pa-open="${esc(f.id)}" class="pa-fund-link">${esc(f.name)}</button><small>${f.code} · ${esc(f.tag_peer_group||f.type)}</small>${trackingChips(f)}</td><td>${pct(weight)}</td>${['R','P','Q'].map(k=>`<td>${scoreBadge(f,k)}</td>`).join('')}<td title="${esc(holdingWin(f)?.start||'—')} 至 ${esc(holdingWin(f)?.end||'—')}">${pct(holdingWin(f)?.value)}<small>${holdingWin(f)?.wins??'—'} / ${holdingWin(f)?.n??'—'} 周</small></td><td>${pct(f.metrics?.['1y']?.vol)}</td><td>${pct(f.metrics?.['5y']?.mdd)}</td><td>${finite(f.size)?num(f.size/1e8):'—'}</td><td class="pa-score-history-cell">${scoreSpark(tracking.fundSeries.get(f.id)?.[state.scoreMetric]||[],state.scoreMetric)}</td><td><span tabindex="0"${investabilityHintAttributes(f)}>${investabilityLabel(getInvestability(f))}</span></td><td><div class="holding-actions"><button type="button" class="holding-follow" data-follow="${esc(f.id)}" aria-expanded="false">持有跟踪</button><button data-pa-pk="${esc(f.id)}">${context.basket.has(f.id)?'移出对比':'加入对比'}</button></div></td></tr>`).join('')}</tbody></table></div></details>`;}
function adjustmentPicker(items){
 const choices=items.filter(x=>state.rows.some(r=>r.fund.id===x.id)).sort((a,b)=>(fundById(a.id)?.R??-1)-(fundById(b.id)?.R??-1));
 if(!choices.some(x=>x.id===state.adjustId))state.adjustId=choices[0]?.id||null;
 return `<label class="pa-goal">观察持仓<select id="pa-target" ${choices.length?'':'disabled'}>${choices.map(item=>`<option value="${esc(item.id)}" ${state.adjustId===item.id?'selected':''}>${esc(fundById(item.id)?.name)} · ${projectRating(fundById(item.id)?.R)}</option>`).join('')||'<option>没有适用持仓</option>'}</select></label>`;
}
function replacementCards(items){
 const relevant=items.filter(x=>x.id===state.adjustId);
 return relevant.map(item=>{
  const own=state.rows.find(r=>r.fund.id===item.id)?.fund,all=[...new Map([...(item.heldCandidates||[]).map(c=>({...c,held:true})),...(item.candidates||[])].map(c=>[c.id,c])).values()],ownVol=own?.metrics?.['1y'];
  const dateTitle=record=>record?.start&&record?.end?`${record.start} 至 ${record.end}`:'暂无有效区间';
  const samePeriod=(a,b)=>a?.start&&a?.end&&a.start===b?.start&&a.end===b?.end;
  const change=(value,direction,unit,comparable=true)=>{
   if(!comparable)return '<small class="pa-candidate-delta">区间不同，查看配对</small>';
   if(!finite(value))return '<small class="pa-candidate-delta">—</small>';
   if(Math.abs(value)<1e-12)return '<small class="pa-candidate-delta">与原持仓持平</small>';
   const better=direction==='low'?value<0:value>0;
   return `<small class="pa-candidate-delta ${better?'pa-better':'pa-weaker'}">较原持仓 ${value>0?'+':''}${num(unit==='pp'?value*100:value,unit==='分'?1:2)}${unit}</small>`;
  };
  const metric=(label,value,detail='',title='')=>`<div class="pa-candidate-metric" title="${esc(title)}"><span>${label}</span><strong>${value}</strong>${detail}</div>`;
  const candidateCard=c=>{
   const detail=loaded.get(c.id)||fundById(c.id),vol=detail?.metrics?.['1y'],excessPaired=samePeriod(c.excess,item.baseExcess);
   return `<article class="pa-candidate-option"><div class="pa-candidate-title"><h3>${esc(c.name)}</h3>${c.held?'<span class="pa-held-label">已持有</span>':''}</div><div class="pa-candidate-meta"><span>${c.code} · ${esc(c.peerGroup)}</span><span class="pa-candidate-admissible">${investabilityLabel(c.eligible==='pass'?'通过':c.eligible==='fail'?'不通过':'资料不足')}</span></div><div class="pa-candidate-metrics">${metric('综合分',scoreBadge(c),change(c.deltaR,'high','分'),`评分日期：${detail?.score_date||'—'}`)}${metric('近1年波动',pct(c.vol),change(finite(c.vol)&&finite(ownVol?.vol)?c.vol-ownVol.vol:null,'low','pp',samePeriod(vol,ownVol)&&vol?.n===ownVol?.n),dateTitle(vol))}${metric('近1年累计超额',pct(c.annualExcess),change(excessPaired&&finite(c.annualExcess)&&finite(item.baseExcess?.value)?c.annualExcess-item.baseExcess.value:null,'high','pp',excessPaired),dateTitle(c.excess))}</div><div class="pa-candidate-actions"><button data-pa-compare="${esc(item.id)}" data-candidate="${esc(c.id)}">对比依据</button><button class="primary" data-pa-preview="${esc(item.id)}" data-candidate="${esc(c.id)}">预览替换</button></div></article>`;
  };
  const rules=all[0]?.reasons||[item.reason||'暂无符合条件的已核验候选'];
  return `<article class="pa-candidate-card"><div class="pa-candidate-origin"><div class="pa-origin-name"><span>当前持仓</span><h3>${esc(own?.name)}</h3><small>${esc(own?.code)} · ${esc(item.peerGroup)}</small></div><div class="pa-origin-metrics">${metric('综合分',scoreBadge(own))}${metric('近1年波动',pct(ownVol?.vol),'',dateTitle(ownVol))}${metric('近1年累计超额',pct(item.baseExcess?.value),'',dateTitle(item.baseExcess))}</div></div><div class="pa-candidate-toolbar"><div><b>${all.length} 只候选直接对照</b><span>预筛 ${item.searched??0} 只 · 已核验 ${item.loadedCandidates??0} 只</span></div><details class="pa-candidate-rules"><summary>查看筛选条件</summary><p>${esc(rules.join('；'))}。</p></details></div><div class="pa-candidates">${all.length?all.map(candidateCard).join(''):'<p class="pa-empty-note">没有满足全部条件的已核验候选，可切换观察持仓或目标。</p>'}</div>${all.length?'<p class="pa-candidate-footnote">超额基准为对应同类均值。红色表示改善，绿色表示走弱；点击“预览替换”查看共同区间的组合变化。</p>':''}</article>`;
 }).join('')||'<div class="pa-empty-note">当前没有触发该目标的持仓，或资料不足以形成可比较的候选。</div>';
}
function renderCandidates(){
 if(!active(version)||!state.model)return;const list=$('.pa-candidate-list');if(!list)return;
 list.innerHTML=replacementCards(state.model.replacements||[]);bindCandidateActions();
}
function bindCandidateActions(){
 document.querySelectorAll('[data-pa-compare]').forEach(b=>b.onclick=()=>compareCandidates(b.dataset.paCompare,b.dataset.candidate));
 document.querySelectorAll('[data-pa-preview]').forEach(b=>b.onclick=()=>previewReplacement(b.dataset.paPreview,b.dataset.candidate));
}
function holdingWin(fund){return state.model?.funds.find(f=>f.id===fund.id)?.excessWeekly1y;}
let holdingSort={key:'R',direction:-1};
function bindHoldingView(){
 const root=$('.pa-holdings'),summary=$('#pw-scores .recent-summary');
 if(!root||!summary)return;
 const table=root.querySelector('table'),wrap=table.parentElement;
 const filter=summary.querySelector('[data-tracking-filter]');
 const productKey=state.rows.map(r=>r.fund.id).join(',');
 if(workspace.holdingView?.key!==productKey)workspace.holdingView={key:productKey,query:'',flagged:false};
 const view=workspace.holdingView;
 const entries=[...table.querySelectorAll('[data-pa-open]')].map(button=>{
   const row=button.closest('tr');
   return {row,fund:context.byId.get(button.dataset.paOpen),alert:!!row.querySelector('.recent-chip')};
 });
 let search,status;
 if(entries.length>10){
   const tools=document.createElement('div');
   tools.className='holding-search';
   tools.innerHTML='<input type="search" autocomplete="off" aria-label="查找当前持仓" placeholder="持仓代码或基金名称"><span role="status"></span>';
   search=tools.firstElementChild;status=tools.lastElementChild;
   search.value=view.query;
   search.oninput=()=>{view.query=search.value.trim();apply()};
   root.insertBefore(tools,wrap);
 }
 const empty=document.createElement('div');
 empty.className='empty holding-empty';empty.hidden=true;wrap.after(empty);
 function apply(initial=false){
   let n=0;
   for(const {row,fund,alert} of entries){
     const show=(!view.flagged||alert)&&(!view.query||fund&&matchesFund(fund,view.query));
     if(row.hidden===show)row.hidden=!show;
     const companion=row.nextElementSibling;
     if(companion?.classList.contains('holding-follow-row'))companion.hidden=!show;
     if(show)n++;
   }
   if(status)status.textContent=n+' / '+entries.length+' 只';
   empty.hidden=!!n;
   if(!n)empty.textContent=view.query?'未找到符合条件的持仓':'当前持仓均未触发近期风险提示';
   filter.setAttribute('aria-pressed',String(view.flagged));
   filter.textContent=view.flagged?'显示全部持仓':'仅看触发持仓';
   if(!initial)wrap.scrollTop=0;
 }
 filter.onclick=()=>{view.flagged=!view.flagged;root.open=true;apply()};
 apply(true);
}
function bindHoldingSort(tracking){
 const table=$('.pa-holdings table');if(!table)return;
 const columns=[['name','基金 / 展示份额'],['weight','权重'],['R','综合 R'],['P','收益 P'],['Q','风险 Q'],['win','近1年超额周胜率'],['vol','近1年波动'],['mdd','近5年回撤'],['size','净资产 / 亿'],['change','评分变化'],['eligible','可投']];
 const rowById=new Map(state.rows.map((row,index)=>[row.fund.id,{...row,index}]));
 function value(row,key){const f=row.fund;switch(key){
  case 'name':return f.name;case 'weight':return row.weight;
  case 'win':return holdingWin(f)?.value;case 'vol':return f.metrics?.['1y']?.vol;case 'mdd':return f.metrics?.['5y']?.mdd;case 'size':return f.size;
  case 'change':return scoreChange(tracking.fundSeries.get(f.id)?.[state.scoreMetric]||[]);
  case 'eligible':return investabilityLabel(getInvestability(f));default:return f[key];
 }}
 function apply(){
  const rows=[...table.tBodies[0].rows].filter(tr=>tr.querySelector('[data-pa-open]'));
  const companions=new Map(rows.map(tr=>[tr,tr.nextElementSibling?.classList.contains('holding-follow-row')?tr.nextElementSibling:null]));
  rows.sort((a,b)=>{
   const ra=rowById.get(a.querySelector('[data-pa-open]').dataset.paOpen),rb=rowById.get(b.querySelector('[data-pa-open]').dataset.paOpen);
   if(!holdingSort)return ra.index-rb.index;
   const av=value(ra,holdingSort.key),bv=value(rb,holdingSort.key);
   const missing=v=>v==null||(typeof v==='number'&&!Number.isFinite(v));
   if(missing(av)||missing(bv))return Number(missing(av))-Number(missing(bv))||ra.index-rb.index;
   const diff=typeof av==='string'?av.localeCompare(bv,'zh-CN'):av-bv;
   return diff*holdingSort.direction||ra.index-rb.index;
  });
  rows.forEach(tr=>{table.tBodies[0].append(tr);const detail=companions.get(tr);if(detail)table.tBodies[0].append(detail);});
  columns.forEach(([key,label],i)=>{
   const th=table.tHead.rows[0].cells[i],button=th.querySelector('[data-holding-sort]'),selected=holdingSort?.key===key;
   th.setAttribute('aria-sort',selected?(holdingSort.direction<0?'descending':'ascending'):'none');
   button.innerHTML=esc(label)+`<span aria-hidden="true">${selected?(holdingSort.direction<0?'↓':'↑'):'↕'}</span>`;
   button.classList.toggle('active',selected);
  });
  const note=$('.pa-holdings summary small');if(note)note.textContent=holdingSort?columns.find(c=>c[0]===holdingSort.key)[1]+(holdingSort.direction<0?' ↓':' ↑'):'按持仓顺序';
 }
 columns.forEach(([key,label],i)=>{
  const th=table.tHead.rows[0].cells[i],selector=th.querySelector('select');
  const button=document.createElement('button');button.type='button';button.dataset.holdingSort=key;button.className='pa-sort-heading';button.textContent=label;
  button.title=key==='change'?'按所选评分较上期变化排序':'点击降序，再点升序，第三次恢复持仓顺序';
  th.replaceChildren(button);if(selector)th.append(selector);
  button.onclick=()=>{holdingSort=holdingSort?.key===key?(holdingSort.direction<0?{key,direction:1}:null):{key,direction:-1};apply();table.parentNode.scrollTop=0;};
 });
 const select=table.querySelector('#pa-score-metric');
 function redrawSeries(){
   for(const cell of table.querySelectorAll('td.pa-score-history-cell')){
     const id=cell.closest('tr').querySelector('[data-pa-open]').dataset.paOpen;
     cell.innerHTML=scoreSpark(tracking.fundSeries.get(id)?.[state.scoreMetric]||[],state.scoreMetric);
   }
   if(holdingSort?.key==='change'){apply();table.parentNode.scrollTop=0}
 }
 select.onchange=()=>{state.scoreMetric=select.value;redrawSeries()};
 apply();
 return next=>{tracking=next;redrawSeries()};
}
function bindResults(tracking){
 const updateSeries=bindHoldingSort(tracking);
 bindHoldingView();
 const buttons=document.querySelectorAll('[data-pa-score-window]');
 buttons.forEach(b=>b.onclick=()=>{
   if(state.scoreWindow===b.dataset.paScoreWindow)return;
   state.scoreWindow=b.dataset.paScoreWindow;
   const next=scoreTracking(state.rows,state.scoreWindow);
   buttons.forEach(button=>{
     button.classList.toggle('active',button===b);
     button.setAttribute('aria-pressed',String(button===b));
   });
   $('.pa-tracking-cards').innerHTML=trackingCards(next);
   mountTrackingPlot(next);updateSeries(next);
 });
 document.querySelectorAll('[data-pa-open]').forEach(b=>b.onclick=()=>context.open(b.dataset.paOpen));
 document.querySelectorAll('[data-pa-pk]').forEach(b=>b.onclick=()=>{context.add(b.dataset.paPk);b.textContent=context.basket.has(b.dataset.paPk)?'移出对比':'加入对比';});
 document.querySelectorAll('[data-pa-window]').forEach(b=>b.onclick=()=>{state.window=b.dataset.paWindow;persist();analyze();});
 const controls=$('.pa-adjust-controls');
 controls.onchange=async e=>{
   candidateAction++;
   state.preview=null;$('#pa-preview').replaceChildren();
   if(e.target.id==='pa-target'){
     state.adjustId=e.target.value;renderCandidates();return;
   }
   if(e.target.id!=='pa-goal')return;
   const token=++version;
   state.goal=e.target.value;state.adjustId=null;state.candidates=[];
   const holdings=state.rows.filter(r=>r.weight>0);
   const selection=diagnosticData.replacementCandidates(holdings,context.funds,[],getInvestability,state.goal);
   Object.assign(state.model,selection);
   $('#pa-target').closest('label').outerHTML=adjustmentPicker(selection.replacements);
   renderCandidates();
   if(selection.pendingCandidateIds.length){
     setLoading(true);
     try{await verifyCandidates(selection.pendingCandidateIds,token)}
     finally{if(active(token))setLoading(false)}
   }else setLoading(false);
 };
 bindCandidateActions();
 $('#pa-export-csv').onclick=exportCSV;$('#pa-export-text').onclick=exportText;
 if($('#pa-undo'))$('#pa-undo').onclick=()=>{const old=state.undo.pop();Object.assign(state,old);syncInput();analyze();};
}
function download(name,text,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob(['\ufeff'+text],{type})),link=document.createElement('a');link.href=url;link.download=name;link.click();URL.revokeObjectURL(url);}
function exportCSV(){const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const rows=[['产品ID','展示代码','名称','权重%','综合分','综合评级','收益分','收益评级','风险分','风险评级','比较组','超额周胜率','跑赢周数','有效周数','超额区间起','超额区间止','近1年年化波动','近5年最大回撤','净资产元','机构占比%','机构报告期','单一持有人占比%','单一持有人报告期','可投状态','核验依据'],...state.rows.map(({fund:f,weight})=>[f.id,f.code,f.name,weight*100,f.R,projectRating(f.R),f.P,projectRating(f.P),f.Q,projectRating(f.Q),f.tag_peer_group,holdingWin(f)?.value,holdingWin(f)?.wins,holdingWin(f)?.n,holdingWin(f)?.start,holdingWin(f)?.end,f.metrics?.['1y']?.vol,f.metrics?.['5y']?.mdd,f.size,f.institution,f.institution_date,f.concentration,concentrationDate(f),investabilityLabel(getInvestability(f)),getInvestability(f).checks?.map(c=>c.label+' '+c.rule+'：'+c.status+'；'+c.evidence).join(' | ')])];download('投资组合持仓明细.csv',rows.map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8');}
function exportText(){const m=state.model,p=m.performance;download('投资组合分析.txt',['投资组合分析',state.demo?'演示组合，仅用于展示功能':'用户输入组合',state.weightNote,`目标：${periodNames[state.window]}；实际区间：${p.start||'—'} 至 ${p.end||'—'}；有效周：${p.n??p.rawMetrics?.n??'—'}`,...(p.metrics||[]).map(x=>`${x.label}：组合 ${formatted(x.value,x.unit)}；基准 ${formatted(x.benchmark,x.unit)}`),'','持仓',...state.rows.map(r=>`${r.fund.code} ${r.fund.name} ${pct(r.weight)}，R ${scoreDisplay(r.fund.R)} / ${projectRating(r.fund.R)}，${investabilityLabel(getInvestability(r.fund))}`),'','依据与关注',...[...(m.strengths||[]),...(m.concerns||[]),...(m.checks||[])].map(x=>x.title+'：'+x.text+' '+evidenceText(x.evidence)),'','方法',...Object.values(m.method||{})].join('\r\n'));}

let candidateAction=0;
async function compareCandidates(originalId,candidateId){
 const token=version,action=++candidateAction;
 if(!state.preview)$('#pa-preview').replaceChildren();
 try{
 const map=await loadMany([originalId,candidateId],token);
 if(!active(token)||action!==candidateAction||originalId!==state.adjustId)return;
 const fs=[map.get(originalId),map.get(candidateId)];let range='1y';
 const modal=document.createElement('dialog');modal.className='pa-modal';document.body.append(modal);
 const draw=()=>{const result=diagnosticData.buildReplacementComparison([fs[0]],[1],fs[0].id,fs[1],context.funds,{window:range==='all'?'3y':range,weekCalendar,...(range==='all'?{startWeek:weekCalendar[0]}:{})}),series=result.status==='paired'?[{name:fs[0].name,points:result.before.path.map(p=>[p.date,p.value])},{name:fs[1].name,points:result.after.path.map(p=>[p.date,p.value])}]:[];
  const fields=[...(result.status==='paired'?result.changes.map(m=>[m.label+' · 共同区间',f=>formatted(f.id===fs[0].id?m.before:m.after,m.unit)]):[]),['综合评级',f=>projectRating(f.R)],['综合分',f=>scoreDisplay(f.R)],['收益分',f=>scoreDisplay(f.P)],['风险分',f=>scoreDisplay(f.Q)],['净资产',f=>formatted(f.size,'yuan')],['单一持有人',f=>noHolderGe20(f)?'＜20%':finite(f.concentration)?num(f.concentration)+'%':SINGLE_HOLDER_UNDISCLOSED],['成立年限',f=>formatted(f.age,'year')],['高频久期',f=>formatted(f.duration,'year')],['可投',f=>investabilityLabel(getInvestability(f))],['现任经理',f=>f.manager||'未披露']];
  modal.innerHTML=`<div class="pa-modal-head"><h2>调整前先比较</h2><button data-close aria-label="关闭对比">×</button></div><div class="pa-role-head"><span>当前持仓：${esc(fs[0].name)}</span><span>${state.rows.some(r=>r.fund.id===candidateId)?'已持有':'候选'}：${esc(fs[1].name)}</span></div><div class="rangechips">${[['1y','近1年'],['3y','近3年'],['all','全部共同历史']].map(([key,label])=>`<button data-modal-window="${key}" class="${range===key?'active':''}">${label}</button>`).join('')}</div>${series.length?combinedChart(series.map((s,i)=>({...s,color:colors[i]})),{title:'当前持仓与候选 · 共同区间',excessChoices:[result.before,result.after].map((performance,i)=>({name:fs[i].name,fundPoints:performance.path.map(p=>[p.date,p.value]),benchmarkPoints:performance.path.map(p=>[p.date,p.benchmark]),benchmarkName:fs[i].type==='一级债基'?'一级债基平均':fs[i].style+'平均'}))}):`<p class="pa-note">${esc(result?.reason||'正在计算共同区间表现…')}</p>`}<p class="pa-note">${esc(result?.start||'—')} 至 ${esc(result?.end||'—')}</p><div class="pa-table-scroll"><table><thead><tr><th>指标</th>${fs.map(f=>`<th>${esc(f.name)}</th>`).join('')}</tr></thead><tbody>${fields.map(([label,value])=>`<tr><td>${label}</td>${fs.map(f=>`<td>${esc(value(f))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  modal.querySelector('[data-close]').onclick=()=>modal.close();modal.querySelectorAll('[data-modal-window]').forEach(b=>b.onclick=()=>{range=b.dataset.modalWindow;draw();});bindChartTooltips(modal);};
 draw();modal.addEventListener('click',e=>{if(e.target===modal)modal.close();});modal.addEventListener('close',()=>modal.remove());modal.showModal();
 }catch(error){if(active(token)&&action===candidateAction)context.toast(error.message);}
}
async function previewReplacement(originalId,candidateId){
 const token=version,action=++candidateAction;
 state.preview=null;$('#pa-preview').textContent='正在计算替换前后的组合表现…';
 try{
 const candidate=loaded.get(candidateId)||await context.load(candidateId);
 if(!active(token)||action!==candidateAction||originalId!==state.adjustId)return;
 if(loaded.size>=200&&!loaded.has(candidateId))loaded.delete(loaded.keys().next().value);
 loaded.set(candidateId,candidate);
 const map=new Map();for(const row of state.rows){const fund=row.fund.id===originalId?candidate:row.fund,old=map.get(fund.id);if(old)old.weight+=row.weight;else map.set(fund.id,{fund,weight:row.weight});}
 const afterRows=[...map.values()],paired=diagnosticData.buildReplacementComparison(state.rows.map(r=>r.fund),state.rows.map(r=>r.weight),originalId,candidate,context.funds,{window:state.window,weekCalendar});
 if(paired.status!=='paired'){$('#pa-preview').innerHTML=`<div class="pa-preview-box"><h3>暂不能比较替换效果</h3><p>${esc(paired.reason)}</p></div>`;return;}
 const before=paired.before,after=paired.after,common=true;
 state.preview={rows:afterRows,originalId,candidateId};const metrics=Array.isArray(after.metrics)?after.metrics:[];
 $('#pa-preview').innerHTML=`<div class="pa-preview-box"><h3>替换后的草案预览</h3><p>${esc(fundById(originalId)?.name)} → ${esc(candidate.name)}；原权重保留，已有持仓自动合并。</p><p class="pa-note">共同样本：${paired.start} 至 ${paired.end}，${paired.n}个有效周。改善与走弱按各指标方向标注。</p><div class="pa-table-scroll"><table><thead><tr><th>指标</th><th>原组合</th><th>替换草案</th><th>草案 − 原组合</th></tr></thead><tbody>${metrics.map(metric=>{const old=(before.metrics||[]).find(x=>x.key===metric.key);return `<tr><td>${esc(metric.label)}</td><td>${formatted(old?.value,metric.unit)}</td><td>${formatted(metric.value,metric.unit)}</td><td>${common&&finite(old?.value)&&finite(metric.value)?differenceMarkup(metric.value-old.value,metric.unit,metric.direction):'—'}</td></tr>`;}).join('')}</tbody></table></div><details><summary>替换前后贡献明细</summary><h4>原组合</h4>${contributions(before,true)}<h4>替换草案</h4>${contributions(after,true)}</details><button id="pa-apply-preview" class="primary">应用到页面草案</button><button id="pa-discard-preview">取消预览</button><small>仅更新页面清单，未执行任何交易。</small></div>`;
 $('#pa-apply-preview').onclick=()=>{state.undo.push({input:state.input,weightMode:state.weightMode,demo:state.demo,choices:{...state.choices}});state.input=afterRows.map(r=>r.fund.code+' '+(r.weight*100).toFixed(8)+'%').join('\n');state.weightMode='custom';state.demo=false;state.choices={};syncInput();analyze();};$('#pa-discard-preview').onclick=()=>{$('#pa-preview').innerHTML='';state.preview=null;};$('#pa-preview').scrollIntoView({block:'nearest',behavior:'smooth'});
 }catch(error){
  if(active(token)&&action===candidateAction){
    $('#pa-preview').replaceChildren();
    context.toast(error.message);
  }
 }
}
