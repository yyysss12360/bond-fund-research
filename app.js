import {refreshQuotes,shareQuotes} from './quotes.js';
import {unpackCatalog,addPeerMetrics} from './catalog-wire.js';
import {inBatches} from './public-reader.js';
import {rememberPage,enterPage,restorePage} from './page-position.js';
let navigationEpoch=0;
import {loadRiskFree,prepareRiskFree} from './sharpe-protocol.js';
import {setShareNames, matchesFund, findExactFund} from './fund-match.js';
import {mountScreener,applyDisplayRules} from './screener.js';
import {resource,readJSON,clearResources,showFailure,saveLocal,readLocal} from './resources.js';
import {projectGrade,projectRating,scoreDisplay} from './ratings.js';
import {installTagHints} from './tag-hints.js';
installTagHints();
const $=s=>document.querySelector(s),esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(x,n=2)=>x==null?'—':Number(x).toFixed(n),pct=x=>x==null?'—':num(x*100)+'%';
let DATA,F=[],byId=new Map(),view='',chosen=null,screener,requestId=0,cache=new Map(),portfolioState=null,routeCleanup=null,marketWorkspaceTab='environment',detailSection=null,entitySource=null;
const restoredBasket=readLocal('bond-pk-v1',[]);
let basket=new Set(Array.isArray(restoredBasket)?restoredBasket.filter(v=>typeof v==='string').slice(0,5):[]);
let catalogPromise, awaitingView=0, monitorSeed=null;
const detailModule=()=>import('./detail.js?v=periods-open');
const pendingLabel=text=>{ $('#app').innerHTML='<div class="panel pro-loading" role="status">'+esc(text)+'</div>' };
function busyError(err){showFailure($('#app'),err,()=>location.reload())}
window.addEventListener('portal-storage-error',()=>toast('本机存储空间不足或受限，请导出记录留存。'));
window.addEventListener('unhandledrejection',e=>{if(view)toast(e.reason?.message||'请求失败，请重试。')});
function toast(t){$('#toast').textContent=t;$('#toast').style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>$('#toast').style.display='none',3000)}
function sync(){saveLocal('bond-pk-v1',[...basket]);$('#pkcount').textContent=basket.size}
function add(id){if(basket.has(id))basket.delete(id);else if(basket.size<5)basket.add(id);else return toast('最多比较5个不同产品');sync();if(view==='screen')screener?.refresh();else if(view==='pk')renderPK()}
const draftKey='bond-portfolio-drafts-v1';
function savedDrafts(){try{const rows=JSON.parse(localStorage.getItem(draftKey)||'[]');return Array.isArray(rows)?rows:[]}catch{return []}}
function usePortfolio({rows,name}={}){
 if(!Array.isArray(rows)||!rows.length)return toast('当前没有可导入的候选产品。');
 const mapped=rows.map(row=>({fund:byId.get(row.id),weight:row.weight}));
 if(mapped.some(row=>!row.fund||typeof row.weight!=='number'||!Number.isFinite(row.weight)||row.weight<0)||!mapped.some(row=>row.weight>0))return toast('候选产品或权重不完整，未改变现有组合。');
 if(portfolioState?.input){const drafts=savedDrafts();drafts.push({savedAt:new Date().toISOString(),state:structuredClone(portfolioState)});saveLocal(draftKey,drafts.slice(-10));}
 portfolioState={input:mapped.filter(row=>row.weight>0).map(row=>row.fund.code+' '+(row.weight*100).toFixed(10)+'%').join('\n'),weightMode:'custom',window:'1y',name:name||'个性选基候选组合',demo:false};
 navigate('portfolio');
}
function restorePortfolio(){const drafts=savedDrafts(),previous=drafts.pop();if(!previous?.state)return toast('暂无可恢复的组合。');saveLocal(draftKey,drafts);portfolioState=previous.state;navigate('portfolio');toast('已恢复导入候选前的组合。');}
const context=()=>{const token=requestId,activeView=view;return {funds:F,byId,generation:DATA.generation,monitor:seed=>{monitorSeed=seed;navigate('monitor')},scoreDate:DATA.score_date,asOf:DATA.as_of,basket,toast,navigate,add,sync,load,loadBatch,showShares,showLimits,usePortfolio,restorePortfolio,hasPreviousPortfolio:savedDrafts().length>0,portfolioSeed:portfolioState,setPortfolioState:state=>{portfolioState=state;if(view==='portfolio')history.replaceState(null,'','#portfolio='+encodeURIComponent(JSON.stringify(state)))},isActive:()=>view===activeView&&requestId===token,analyze:id=>{const f=F.find(f=>f.id===id);portfolioState={input:f?.code||id,weightMode:'equal',window:'1y'};navigate('portfolio')},open:id=>{chosen=id;navigate('detail')}}};
function markActive(v){
 const key=v==='monitor'?'portfolio':v;
 const list=document.querySelectorAll('.portal-nav [data-view]');
 for(const b of list){
   const active=b.dataset.view===key;
   b.classList.toggle('active',active);
   if(active){b.setAttribute('aria-current','page');const parent=b.parentElement;if(b.offsetLeft<parent.scrollLeft||b.offsetLeft+b.offsetWidth>parent.scrollLeft+parent.clientWidth)parent.scrollLeft=b.offsetLeft-12}
   else b.removeAttribute('aria-current');
 }
 const button=document.querySelector('.portal-nav [data-view="'+key+'"]');
 const title=button?.getAttribute('aria-label')||button?.firstChild.textContent.trim();
 document.title=(v==='monitor'?'持仓监测':title||'研究')+' · 债券基金研究与评价';
 document.body.dataset.module=v;
}
async function navigate(v){
 const serial=++awaitingView;
 if(!DATA && v!=='monitor'){
    pendingLabel('正在载入基金目录…');
    try{await ensureCatalog()}catch(error){if(serial===awaitingView)busyError(error);return}
    if(serial!==awaitingView)return;
 }
 if(v==='personal'){v='environment';marketWorkspaceTab='selection';}
 rememberPage();routeCleanup?.();routeCleanup=null;screener?.dispose?.();screener=null;
 document.querySelector('#modal[open]')?.close();
 const epoch=++navigationEpoch,key=v==='detail'?'detail:'+(chosen||'landing'):v,explicitSection=detailSection;
 enterPage(key);view=v;requestId++;window.scrollTo({top:0,left:0,behavior:'instant'});
 markActive(v);
 history.replaceState(null,'',v==='detail'&&chosen?'#fund='+encodeURIComponent(chosen):v==='portfolio'&&portfolioState?'#portfolio='+encodeURIComponent(JSON.stringify(portfolioState)):v==='environment'&&marketWorkspaceTab==='selection'?'#environment=selection':'#'+v);
 try{
 if(!['screen','monitor'].includes(v)){
   pendingLabel('正在加载…');
   const warm={detail:detailModule,pk:()=>import('./pk.js'),research:()=>import('./research.js'),portfolio:()=>import('./diagnostic.js')};
   await Promise.all([['detail','pk','portfolio'].includes(v)?loadPeerMetrics():null,warm[v]?.(),v==='detail'&&!chosen?null:loadRiskFree(),
      v==='detail'&&chosen?load(chosen):null]);
   if(epoch!==navigationEpoch)return;
 }
 if(v==='screen')screener=mountScreener(context());
 else if(v==='detail'){if(chosen)await openFund(chosen);else detailLanding((await detailModule()).detailExamples);}
 else if(v==='pk')await renderPK();
 else if(v==='portfolio')await renderPortfolio();
 else if(v==='monitor')await renderMonitor();
 else if(v==='environment')await renderEnvironment();
 else await research();
 if(epoch===navigationEpoch&&!explicitSection)restorePage(key,()=>epoch===navigationEpoch);
 }catch(error){if(epoch===navigationEpoch)showFailure($('#app'),error,()=>navigate(v))}
}
async function openEntity(type,id){
 rememberPage();const epoch=++navigationEpoch,key=type+':'+id;enterPage(key);
 if(!['manager','company'].includes(view))entitySource=view==='pk'?'pk':null;
 routeCleanup?.();routeCleanup=null;view=type;requestId++;window.scrollTo({top:0,left:0,behavior:'instant'});
 document.querySelectorAll('nav button[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===(entitySource==='pk'?'pk':'detail')));
 markActive(entitySource==='pk'?'pk':'detail');
 pendingLabel('正在载入管理信息…');
 try{const [{mountEntity}]=await Promise.all([import('./entity-profiles.js'),loadRiskFree(),loadPeerMetrics()]);
 if(epoch===navigationEpoch)await mountEntity({...context(),sourceFund:chosen,sourceView:entitySource},type,id);
 }catch(error){if(epoch===navigationEpoch)showFailure($('#app'),error,()=>openEntity(type,id))}
 if(epoch===navigationEpoch)restorePage(key,()=>epoch===navigationEpoch);
}
async function routeFromHash(){
 const path=location.hash.slice(1);
 if(path==='monitor')return navigate('monitor');
 if(!DATA){try{await ensureCatalog()}catch(e){if(location.hash.slice(1)===path)busyError(e);return}if(location.hash.slice(1)!==path)return}
 let hash='';try{hash=decodeURIComponent(path)}catch{toast('链接格式有误，已返回基金筛选。')}
 if(hash.startsWith('manager=')){openEntity('manager',hash.slice(8));return;}if(hash.startsWith('company=')){openEntity('company',hash.slice(8));return;}if(hash==='environment=selection'||hash==='personal'){marketWorkspaceTab='selection';navigate('environment');return;}if(hash==='environment')marketWorkspaceTab='environment';if(hash.startsWith('portfolio=')){try{
 const parsed=JSON.parse(hash.slice(10));
 if(!parsed||typeof parsed.input!=='string'||parsed.input.length>80000||
    (parsed.name!=null&&typeof parsed.name!=='string')||(parsed.window&&!['1y','2y','3y'].includes(parsed.window))||
    (parsed.weightMode&&!['equal','custom','wt'].includes(parsed.weightMode)))throw Error('组合链接格式有误');
 portfolioState=parsed
}catch{portfolioState=null;toast('组合链接无法解析，请重新输入持仓')}navigate('portfolio');return}if(hash.startsWith('batch=')){portfolioState={input:hash.slice(6),weightMode:'equal',window:'1y'};navigate('portfolio');return}if(hash.startsWith('fund=')){let [key,section]=hash.slice(5).split('&section=');detailSection=section==='manager'?'detail-manager':null;let f=F.find(f=>f.id===key)||findExactFund(F,key);if(f){chosen=f.id;navigate('detail');return}}navigate(['pk','detail','portfolio','research','environment','personal'].includes(hash)?hash:'screen')}
window.addEventListener('hashchange',routeFromHash);
 document.querySelector('.skip').onclick=e=>{e.preventDefault();$('#content').focus()};
const marketToday=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function upcomingDate(value){
 return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value>=marketToday ? value : null;
}
function attachChannel(share,snapshot){
 const row=snapshot.rows[String(share.code).split('.')[0]];
 share.channel=row||null;
 share.channel_date=row?snapshot.date:null;
 share.next_open=upcomingDate(row?.next_open);
}
function fullFund(id,raw,extra,catalog,summary){
 if(catalog!==DATA)throw Error('基金数据已更新，请重新打开产品。');
 if(!summary||raw?.id!==id)throw Error('基金资料与当前产品不匹配');
 const fund=applyDisplayRules(raw);
 attachChannel(fund,catalog.channel);
 for(const share of fund.shares||[])attachChannel(share,catalog.channel);
 fund.display_ranks=summary.display_ranks;
 fund.recent_tracking=summary.recent_tracking;
 if(extra)fund.profile_extra=extra;
 return fund;
}
function cacheFund(storage,id,promise){
 if(storage.size>=96)storage.delete(storage.keys().next().value);
 storage.set(id,promise);
 promise.catch(()=>{if(storage.get(id)===promise)storage.delete(id)});
 return promise;
}
async function load(id){
 const batch=cache,catalog=DATA,summary=byId.get(id);
 if(!summary)throw Error('该基金暂无资料');
 if(batch.has(id)){
   const current=batch.get(id);batch.delete(id);batch.set(id,current);
   return current;
 }
 const key=encodeURIComponent(id)+'.json',snapshot=catalog.generation;
 return cacheFund(batch,id,readJSON('data/funds/'+key,{snapshot})
   .then(([raw,extra])=>fullFund(id,raw,extra,catalog,summary)));
}
async function loadBatch(ids){return inBatches(ids,load);}
async function openFund(id){let token=++requestId;$('#app').innerHTML='<section class="panel empty">正在读取基金评价…</section>';try{const fund=await load(id);if(token!==requestId||view!=='detail')return;const {mountDetail}=await detailModule();if(token!==requestId)return;await mountDetail({...context(),fund});if(detailSection){const section=detailSection;detailSection=null;requestAnimationFrame(()=>document.getElementById(section)?.scrollIntoView({block:"start"}))}}catch(e){if(token===requestId)showFailure($('#app'),e,()=>openFund(id))}}
function detailLanding(detailExamples){
 $('#app').innerHTML=`<div class="portal-module-heading"><div><h2>基金评价</h2><p>查看单只基金的评分、绩效表现与持仓配置</p></div><div class="detail-example-tabs"><button data-family="pure" class="active">纯债基金</button><button data-family="primary">一级债基</button></div></div><section class="panel detail-landing"><input id="detail-find" placeholder="输入基金名称或代码" autocomplete="off"><div id="detail-results"></div><div id="detail-examples"></div></section>`;
 const bind=()=>document.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>{chosen=b.dataset.detail;navigate('detail')});
 function examples(family){$('#detail-examples').innerHTML=detailExamples(F,{family,count:3}).map(g=>`<article class="detail-example-group ${g.key}"><h3>${g.label}</h3><p>${g.description}</p>${g.funds.map(f=>`<button data-detail="${esc(f.id)}"><span class="detail-example-grade grade-${projectGrade(f.R)}">${projectRating(f.R)}</span><span class="detail-example-name">${esc(f.name)}<small>${f.code} · ${esc(f.type)} · ${esc(f.style)}</small></span><strong class="grade-text-${projectGrade(f.R)}">${scoreDisplay(f.R)}<small>综合分</small></strong></button>`).join('')||'<p>当前没有符合条件的基金</p>'}</article>`).join('');bind()}
 document.querySelectorAll('[data-family]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-family]').forEach(x=>x.classList.toggle('active',x===b));examples(b.dataset.family)});
 $('#detail-find').oninput=e=>{const q=e.target.value.trim().toLowerCase();$('#detail-results').innerHTML=(q?F.filter(f=>matchesFund(f,q)).slice(0,12):[]).map(f=>`<button data-detail="${esc(f.id)}">${esc(f.name)}<small>${f.code} · ${esc(f.type)} · ${esc(f.style)}</small></button>`).join('');$('#detail-examples').hidden=!!q;bind()};examples('pure');
}
async function renderPK(){const ctx=context(),{mountPK}=await import('./pk.js');if(ctx.isActive())return mountPK(ctx)}
function channelTable(shares){
 const amount=v=>typeof v==='number'?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):v??'未披露';
 const rows=shares.map(s=>{
  const ch=s.channel||{};
  return `<tr><td>${esc(s.name)}<small>${esc(s.code)}</small></td>${[ch.subscribe,ch.redeem,amount(ch.minimum),amount(ch.daily_limit),s.next_open||'—'].map(v=>`<td>${esc(v??'未披露')}</td>`).join('')}</tr>`;
 });
 return `<div class="tablewrap"><table class="operation-limits"><thead><tr>${['基金份额','申购状态','赎回状态','购买起点 / 元','日累计申购限额 / 元','下一开放日'].map(v=>`<th>${v}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function channelSource(){
 return '天天基金销售渠道 · 数据采集日 '+esc(DATA.channel.date)+'（北京时间）';
}
function showLimits(f){
 $('#modalbody').innerHTML=`<h2>申赎状态与申购限额</h2><p>${esc(f.name)} · ${channelSource()}</p>${channelTable(f.shares||[])}`;
 $('#modal').showModal();
}
function showShares(f){
const quotes=f.profile_extra?.share_nav||{};
const navRows=f.shares.flatMap(s=>shareQuotes(s.code,quotes[s.code]||[]).slice().reverse().map(([date,unit,acc])=>`<tr><td>${esc(s.name)}<small>${esc(s.code)}</small></td><td>${esc(date)}</td><td>${num(unit,4)}</td><td>${num(acc,4)}</td></tr>`)).join('');
const navTable=navRows?`<h3>各份额最近两次净值</h3><div class="tablewrap"><table><thead><tr><th>基金份额</th><th>净值日</th><th>单位净值</th><th>累计净值</th></tr></thead><tbody>${navRows}</tbody></table></div>`:'';
const feeNames={management_fee:'管理费',custodian_fee:'托管费',sales_service_fee:'销售服务费',subscription_fee:'申购费',purchase_fee:'认购费',redemption_fee:'赎回费',subscribe_fee:'申购费',redeem_fee:'赎回费'};
$('#modalbody').innerHTML=`<h2>份额差异与费率</h2><p class="muted">${channelSource()}</p>${channelTable(f.shares)}${navTable}<p class="muted">费率档位按份额列示，资料查询日为 2026-11-15。</p>${f.shares.map(s=>`<h3>${esc(s.name)} · ${esc(s.code)}</h3><details><summary>查看 ${s.fees.length} 个费率档位</summary><div class="tablewrap"><table><thead><tr><th>费用</th><th>渠道 / 收费</th><th>比例 / 固定金额（元）</th><th>金额下限～上限 / 万元</th><th>持有天数下限～上限</th></tr></thead><tbody>${s.fees.map(v=>`<tr><td>${esc(feeNames[v.fee_type]||v.fee_type)}</td><td>${v.market_type==='otc'?'场外':'场内'} / ${v.charge_type==='front'?'前端':'后端'}</td><td>${pct(v.fee_ratio)} / ${num(v.fee_value)}</td><td>${num(v.inv_floor)}～${num(v.inv_cap)}</td><td>${num(v.holding_period_floor)}～${num(v.holding_period_cap)}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}`;$('#modal').showModal()}

async function research(){const ctx=context(),{mountResearch}=await import('./research.js');if(ctx.isActive())return mountResearch(ctx)}
async function renderMonitor(){
 const token=requestId,seed=monitorSeed;monitorSeed=null;
 pendingLabel('正在载入持仓监测…');
 const {mountMonitor}=await import('./monitor.js');
 if(token!==requestId)return;
 const mount=await mountMonitor($('#app'),{seed,toast,navigate,isActive:()=>token===requestId});
 if(token!==requestId)mount?.dispose?.();
 else if(mount){
   monitorVersion=mount.version;monitorRun=mount.runId;
   routeCleanup=()=>mount.dispose();
 }
}
async function renderPortfolio(){const token=requestId;$('#app').innerHTML='<section class="panel empty">正在读取投资组合分析…</section>';try{const {mountDiagnostic}=await import('./diagnostic.js');if(view==='portfolio'&&token===requestId)return mountDiagnostic(context())}catch(e){if(view==='portfolio'&&token===requestId)$('#app').innerHTML='<section class="panel empty">'+esc(e.message)+'</section>'}}
function setMarketWorkspace(section){
 marketWorkspaceTab=section;
 document.querySelectorAll('[data-workspace]').forEach(button=>{const active=button.dataset.workspace===section;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
 document.querySelectorAll('nav button[data-view]').forEach(button=>button.classList.toggle('active',button.dataset.view==='environment'));
 history.replaceState(null,'',section==='selection'?'#environment=selection':'#environment');
}
function scrollMarketWorkspace(section){
 setMarketWorkspace(section);
 const target=$('#market-workspace-'+section);
 target?.scrollIntoView({block:'start',behavior:'instant'});
 target?.focus({preventScroll:true});
}
async function renderEnvironment(){
 const token=requestId,ctx=context();
 $('#app').innerHTML=`<div class="environment-page"><div class="portal-module-heading"><div><h2>久期与风险偏好选基</h2></div><div class="pro-sections market-workspace-nav" role="group" aria-label="本页快捷定位"><button type="button" data-workspace="environment" aria-controls="market-workspace-environment">久期、分歧与拥挤度</button><button type="button" data-workspace="selection" aria-controls="market-workspace-selection">风险偏好选基</button></div></div><section id="market-workspace-environment" class="market-workspace-section" tabindex="-1" aria-label="基金久期分析"><div id="environment-duration"><section class="panel empty">正在读取同日久期统计…</section></div></section><section id="market-workspace-selection" class="market-workspace-section" tabindex="-1" aria-labelledby="selection-section-title"><div class="workspace-section-heading"><div><h2 id="selection-section-title">风险偏好选基</h2><p>调整收益与风险配比，比较候选名单和组合表现</p></div></div><div id="environment-selection"><section class="panel empty">正在读取评分工作区…</section></div></section></div>`;
 window.bondWorkspace?.sectionNav(document.querySelector('.market-workspace-nav'));
 setMarketWorkspace(marketWorkspaceTab);
 document.querySelectorAll('[data-workspace]').forEach(button=>button.onclick=()=>scrollMarketWorkspace(button.dataset.workspace));
 const mounted=[];let frame=null;
 const onScroll=()=>{if(frame!==null)return;frame=requestAnimationFrame(()=>{frame=null;if(token!==requestId)return;const selection=$('#market-workspace-selection');if(!selection)return;const section=selection.getBoundingClientRect().top<=120?'selection':'environment';if(section!==marketWorkspaceTab)setMarketWorkspace(section);});};
 routeCleanup=()=>{window.removeEventListener('scroll',onScroll);if(frame!==null)cancelAnimationFrame(frame);mounted.forEach(item=>item?.dispose?.());};
 const modules=[['duration-environment.js','mountDurationEnvironment','#environment-duration'],['personal-selection.js','mountPersonalSelection','#environment-selection']];
 await Promise.allSettled(modules.map(async([file,name,selector])=>{
  const host=$(selector);
  try{const module=await import('./'+file);if(token!==requestId||!host.isConnected)return;const instance=await module[name](host,ctx);if(token!==requestId||!host.isConnected)instance?.dispose?.();else mounted.push(instance);}
  catch(error){if(token===requestId&&host.isConnected)host.innerHTML='<section class="panel empty">'+esc(error.message)+'</section>';}
 }));
 if(token!==requestId)return;
 if(marketWorkspaceTab==='selection')scrollMarketWorkspace('selection');
 window.addEventListener('scroll',onScroll,{passive:true});
}

document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{if(b.dataset.view===view)return;navigate(b.dataset.view);});$('#closemodal').onclick=()=>$('#modal').close();$('#method').onclick=()=>{$('#modalbody').innerHTML='<h2>指标定义</h2><p><b>收益分 P：</b>前30%周领先频率与截尾超额均值等权合成。</p><p><b>综合分 R：</b>收益分经同类稳健β调整后，对残差重新排名。</p><p><b>风险分 Q：</b>75%低总波动与25%低绝对下行波动，高分表示相对稳健。</p><p><b>同类：</b>纯债按利率型、信用型分组；一级债基单独分组。</p>';$('#modal').showModal()};
let peersReady;
function loadPeerMetrics(){
 if(!peersReady)peersReady=readJSON('pro-data/peers.json',{timeout:60000})
  .then(extra=>addPeerMetrics(DATA,extra)).catch(error=>{peersReady=null;throw error;});
 return peersReady;
}
async function prepareCatalog(){
 const {data:wire,version}=await resource('pro-data/screen.json',{timeout:60000});const catalog=unpackCatalog(wire);
 catalog.generation=version;
 const channel=catalog.channel;
 channel.date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(channel.observed_at));
 const index=new Map();
 for(const f of catalog.funds){
   attachChannel(f,channel);applyDisplayRules(f);index.set(f.id,f);
 }
 return {catalog,index};
}
function applyCatalog({catalog,index}){
 setShareNames(catalog.names);delete catalog.names;
 DATA=catalog;F=catalog.funds;byId=index;cache=new Map();
 displayedRun=catalog.run_id;
 basket=new Set([...basket].filter(id=>byId.has(id)));sync();
}
function ensureCatalog(){
 if(DATA)return Promise.resolve();
 if(!catalogPromise)catalogPromise=prepareCatalog().then(applyCatalog).finally(()=>catalogPromise=null);
 return catalogPromise;
}
let displayedRun,monitorVersion,monitorRun;
$('#pkcount').textContent=basket.size;
routeFromHash().catch(busyError);

const updatePanel=document.getElementById('update-panel');
const newRelease=document.getElementById('new-release');
newRelease.onclick=()=>location.reload();
document.getElementById('update-info').onclick=async()=>{
 updatePanel.showModal();
 try{
  const r=await fetch('release.json',{cache:'no-store'});
  if(r.ok){
   const latest=await r.json();
   newRelease.hidden=!(latest.run_id>document.documentElement.dataset.version);
  }
 }catch{/* The dialog still describes the version currently on screen. */}
};
let quoteTimer;
document.getElementById('public-quote-refresh').onclick=async()=>{
 const result=document.getElementById('quote-result');
 clearTimeout(quoteTimer);
 result.hidden=true;
 await refreshQuotes(true);
 result.textContent=document.getElementById('public-quote-state').textContent;
 result.hidden=false;
 quoteTimer=setTimeout(()=>result.hidden=true,5500);
};
document.getElementById('daily-public').onclick=async()=>{
 updatePanel.close();
 if(view!=='screen')await navigate('screen');
 const preset=document.getElementById('preset');
 if(!preset)return;
 preset.value='最新净值';preset.dispatchEvent(new Event('change'));
 document.querySelector('.sv3-table-actions')?.scrollIntoView({block:'start'});
};
function checkLatest(){if(!document.hidden)refreshQuotes()}
document.addEventListener('visibilitychange',checkLatest);
if(document.readyState==='complete')checkLatest();
else window.addEventListener('load',checkLatest,{once:true});
