import {matchesFund} from './fund-match.js';
import {projectGrade,projectRating,scoreDisplay} from './ratings.js';
import {renderPagination} from './pagination.js';
import {managerTenureMetrics} from './manager-metrics.js';

const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const valid=v=>typeof v==='number'&&Number.isFinite(v);
const num=(v,n=2)=>valid(v)?v.toFixed(n):'—';
const pct=v=>valid(v)?num(v*100)+'%':'—';
const link=(type,id,name)=>`<a class="entity-link" href="#${type}=${encodeURIComponent(id)}">${esc(name)}</a>`;
const unique=rows=>[...new Map(rows.map(f=>[f.id,f])).values()];
export const tenure=a=>managerTenureMetrics(a);
export function buildEntities(funds,data,scoreDate){
 const byId=new Map(funds.map(f=>[f.id,f])),managers=Object.values(data.managers).map(m=>{
  const appointments=m.appointments.filter(a=>byId.has(a.fund_id));
  return {...m,appointments,products:unique(appointments.filter(a=>a.is_current).map(a=>byId.get(a.fund_id)))};
 });
 const companies=[...new Set(funds.map(f=>f.company).filter(Boolean))].map(name=>({id:name,name,products:funds.filter(f=>f.company===name)}));
 for(const entities of [managers,companies]){
  for(const e of entities){
   e.pure=e.products.filter(f=>['中长期纯债','短债'].includes(f.type));
   e.scores={};
   for(const scope of ['pure','primary','all']){
    const products=e.products.filter(f=>scope==='all'||(scope==='pure'?['中长期纯债','短债'].includes(f.type):f.type==='一级债基'));
    const scored=products.filter(f=>valid(f.R)&&f.score_date===scoreDate);
    e.scores[scope]={count:products.length,scored:scored.length,average:scored.length?scored.reduce((sum,f)=>sum+f.R,0)/scored.length:null};
   }
   e.average=e.scores.pure.average;
   e.sized=e.products.filter(f=>valid(f.size));
   e.size=e.sized.length?e.sized.reduce((s,f)=>s+f.size,0)/1e8:null;
  }
  for(const scope of ['pure','primary','all']){
   const eligible=entities.map(e=>e.scores[scope]).filter(s=>valid(s.average));
   for(const score of eligible){
    const below=eligible.filter(x=>x.average<score.average).length,equal=eligible.filter(x=>x.average===score.average).length;
    score.percentile=100*(below+(equal+1)/2)/eligible.length;
    score.rank=1+eligible.filter(x=>x.average>score.average).length;score.population=eligible.length;
   }
  }
 }
 return {managers,companies,byId};
}
function openEntityRanking(host, model, originType, entity, scope, label, scoreDate) {
 const dlg = document.createElement('dialog');
 dlg.className = 'entity-rank-dialog';
 dlg.setAttribute('aria-labelledby', 'entity-rank-title');
 dlg.innerHTML = `<div class="rank-heading"><h2 id="entity-rank-title"></h2><button type="button" class="rank-close" aria-label="关闭排名" autofocus>关闭 ×</button></div>
   <div class="rank-tools"><div class="rank-types" role="group" aria-label="排名对象"><button type="button" data-rank-type="manager">基金经理</button><button type="button" data-rank-type="company">基金公司</button></div><input type="search" aria-label="搜索排名" class="rank-search"><button type="button" class="rank-locate">定位当前</button></div>
   <p class="rank-basis">评分日 ${esc(scoreDate)} · 在管产品去重后，按有效综合分 R 等权平均，按未取整均分排名，同分并列。</p>
   <div class="rank-scroll"><table><thead><tr><th scope="col">名次</th><th scope="col" class="rank-name"></th><th scope="col">平均综合分</th><th scope="col">评分分位</th><th scope="col" title="同一评分日有有效综合分的产品数 / 此范围内在管产品数">参评 / 在管</th></tr></thead><tbody></tbody></table></div><div class="rank-pages"></div>`;
 host.append(dlg);
 const find = selector => dlg.querySelector(selector);
 const search = find('.rank-search'), frame = find('.rank-scroll'), locate = find('.rank-locate');
 const pageSize = 15;
 let type, entries, selectedIndex, page;
 function draw() {
   const term = search.value.trim().toLocaleLowerCase();
   const matches = term ? entries.filter(row => row.searchName.includes(term)) : entries;
   const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
   const visible = matches.slice((page - 1) * pageSize, page * pageSize);
   find('tbody').innerHTML = visible.map(({item,companies,score}) => {
     const current = type === originType && item.id === entity.id;
     return `<tr${current?' aria-current="true"':''}><td>${score.rank}</td><td class="rank-name">${link(type,item.id,item.name)}${current?' <small class="rank-current">当前</small>':''}${companies.length?`<span class="rank-companies">${companies.map(company=>link('company',company,company)).join('、')}</span>`:''}</td><td>${num(score.average,2)}</td><td>${num(score.percentile,1)}%</td><td>${score.scored} / ${score.count}</td></tr>`;
   }).join('') || '<tr><td colspan="5" class="rank-empty">没有匹配的排名记录</td></tr>';
   frame.scrollTop = 0;
   renderPagination(find('.rank-pages'), {page,totalPages,empty:!matches.length,summary:term?`匹配 ${matches.length} / ${entries.length}`:`共 ${entries.length} ${type==='manager'?'位经理':'家公司'}`,label:'排名分页',onChange:n=>{page=n;draw()}});
 }
 function locateCurrent() {
   search.value = '';
   page = selectedIndex >= 0 ? Math.floor(selectedIndex / pageSize) + 1 : 1;
   draw();
   const row = find('tr[aria-current]');
   if (row) frame.scrollTop += row.getBoundingClientRect().top - frame.getBoundingClientRect().top - (frame.clientHeight - row.offsetHeight) / 2;
 }
 function showType(next) {
   type = next;
   const manager = type === 'manager', name = manager ? '基金经理' : '基金公司';
   entries = (manager ? model.managers : model.companies).filter(item => valid(item.scores[scope].average)).map(item => {
     const products = scope === 'all' ? item.products : scope === 'pure' ? item.pure : item.products.filter(f=>f.type==='一级债基');
     const companies = manager ? [...new Set(products.map(f=>f.company).filter(Boolean))] : [];
     return {item,companies,score:item.scores[scope],searchName:[item.name,...companies].join(' ').toLocaleLowerCase()};
   }).sort((a,b)=>a.score.rank-b.score.rank || a.item.name.localeCompare(b.item.name,'zh-CN') || a.item.id.localeCompare(b.item.id));
   selectedIndex = type === originType ? entries.findIndex(row=>row.item.id===entity.id) : -1;
   find('h2').textContent = `${name}排名 · ${scope==='pure'?'全部纯债':label}`;
   find('th.rank-name').textContent = name;
   search.placeholder = manager ? '搜索经理或公司名称' : '搜索公司名称';
   locate.hidden = selectedIndex < 0;
   dlg.querySelectorAll('[data-rank-type]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rankType===type)));
   locateCurrent();
 }
 dlg.querySelectorAll('[data-rank-type]').forEach(b=>b.onclick=()=>showType(b.dataset.rankType));
 search.oninput = () => {page=1;draw()};
 locate.onclick = locateCurrent;
 find('.rank-close').onclick = () => dlg.close();
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 dlg.onclick = event => {
   if (event.target.closest('a.entity-link') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { dlg.close(); return; }
   if (event.target !== dlg) return;
   const rect = dlg.getBoundingClientRect();
   if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dlg.close();
 };
 dlg.showModal();
 showType(originType);
}
import {readJSON,showFailure} from './resources.js';
const entityCache=new WeakMap();
function entityData(ctx){
 const funds=ctx.funds;
 if(!entityCache.has(funds)){
   const task=Promise.all([readJSON('entity-profiles.json'),readJSON('manager-performance.json',{optional:true})])
     .then(([data,metrics])=>{
       const model=buildEntities(funds,data,ctx.scoreDate);
       const byProduct=new Map(),byCompany=new Map();
       for(const m of model.managers){
         const names=new Set();
         for(const f of m.products){
            if(!byProduct.has(f.id))byProduct.set(f.id,[]);
            byProduct.get(f.id).push(m);
            names.add(f.company);
         }
         for(const name of names){
            if(!byCompany.has(name))byCompany.set(name,[]);
            byCompany.get(name).push(m);
         }
       }
       return {model,byProduct,byCompany,performance:metrics||{}};
     }).catch(error=>{entityCache.delete(funds);throw error});
   entityCache.set(funds,task);
 }
 return entityCache.get(funds);
}
export async function mountEntity(ctx,type,id){
 const host=document.querySelector('#app');
 host.innerHTML='<section class="panel empty">正在读取产品与任职信息…</section>';
 try{
  const {model,byProduct,byCompany,performance}=await entityData(ctx);
  if(!ctx.isActive())return;
  const isManager=type==='manager';
  const entity=(isManager?model.managers:model.companies).find(e=>e.id===id);
  if(!entity){host.innerHTML='<section class="panel empty">暂无相关资料 <a href="#detail">返回基金评价</a></section>';return;}
  let tab='current',filter='all',query='',page=1,sort='R',descending=true;
  const currentManagers=isManager?[]:byCompany.get(id)||[];
  const related=isManager?[...new Set(entity.products.map(f=>f.company))].map(c=>link('company',c,c)).join(' · '):`${currentManagers.length} 位在管债基经理`;
  let scoreScope=entity.pure.length?'pure':'primary';
  const stats=[['在管债基',entity.products.length+'<small>只</small>',`纯债 ${entity.pure.length} 只 · 一级 ${entity.products.filter(f=>f.type==='一级债基').length} 只`],
   ['覆盖债基规模',num(entity.size)+'<small>亿元</small>',`${entity.sized.length} 只有规模记录`]];
  host.innerHTML=`<div class="entity-page"><section class="panel entity-header"><div class="entity-heading"><div><div class="entity-eyebrow">${isManager?'基金经理':'基金公司'}</div><h1>${esc(entity.name)}</h1><p>${related||'暂无在管债基'}</p></div><a class="entity-back" href="${ctx.sourceView==='pk'?'#pk':ctx.sourceFund?'#fund='+encodeURIComponent(ctx.sourceFund)+'&section=manager':'#detail'}">${ctx.sourceView==='pk'?'返回基金对比':'返回基金评价'}</a></div><div class="entity-stats">${stats.map(([label,value,sub])=>`<article><span>${label}</span><strong>${value}</strong><small>${sub}</small></article>`).join('')}<article class="entity-score-card"><div class="entity-score-tabs rangechips">${[['pure','纯债'],['primary','一级'],['all','综合']].map(([k,n])=>`<button data-score-scope="${k}">${n}</button>`).join('')}</div><div id="entity-score-summary"></div></article></div><div class="entity-scope">产品范围：当前基金池的中长期纯债、短债和一级债基 · 评分 ${esc(ctx.scoreDate)}</div></section>
   <section class="panel entity-products"><div class="entity-toolbar"><h2>管理产品</h2><div class="rangechips">${isManager?'<button data-entity-tab="current" class="active">在管产品</button><button data-entity-tab="past">历史任职</button>':''}</div><input id="entity-search" placeholder="搜索产品名称或代码" aria-label="搜索管理产品"></div><div class="entity-filters rangechips">${[['all','全部'],['中长期纯债','中长期纯债'],['短债','短债'],['一级债基','一级债基']].map(([k,v])=>`<button data-entity-type="${k}" class="${k==='all'?'active':''}">${v}</button>`).join('')}<span id="entity-count"></span></div><div class="tablewrap"><table class="entity-table"><thead id="entity-table-head"></thead><tbody id="entity-table-body"></tbody></table></div><div id="entity-pages"></div></section>
   ${!isManager?`<section class="panel"><h2>在管债基经理 <small>· ${currentManagers.length} 位</small></h2><div class="entity-manager-grid">${currentManagers.sort((a,b)=>(b.average??-1)-(a.average??-1)).map(m=>{const products=m.products.filter(f=>f.company===id),scored=products.filter(f=>['中长期纯债','短债'].includes(f.type)&&valid(f.R)&&f.score_date===ctx.scoreDate);return `<article>${link('manager',m.id,m.name)}<span>本公司在管 ${products.length} 只</span><b>纯债平均综合分 ${scored.length?num(scored.reduce((s,f)=>s+f.R,0)/scored.length,1):'—'}</b></article>`}).join('')}</div></section>`:''}</div>`;
  function drawScore(){
   const score=entity.scores[scoreScope],label={pure:'纯债',primary:'一级债基',all:'纯债与一级债基'}[scoreScope],who=isManager?'经理':'公司';
   host.querySelector('#entity-score-summary').innerHTML=`<div class="entity-score-values"><div><span>在管产品平均综合分</span><strong>${num(score.average,1)}</strong></div><div><span>${who}评分分位</span><strong>${valid(score.percentile)?num(score.percentile,1)+'<small>%</small>':'—'}</strong></div></div><p>参与评分 ${score.scored} / ${score.count} 只 · <button type="button" class="entity-rank-link" aria-haspopup="dialog">${score.population?`全部${label}${who}第 ${score.rank} / ${score.population} 名`:`查看全部${label}${who}排名`}<span aria-hidden="true"> ›</span></button></p>`;
   host.querySelector('.entity-rank-link').onclick=()=>openEntityRanking(host,model,type,entity,scoreScope,label,ctx.scoreDate);
   host.querySelector('.entity-score-card').title=`${label}在管产品去重后，同一评分日综合分R的等权平均；与当前产品池内全部有有效${label}评分的${who}比较，分位越高、平均分越高。`;
   host.querySelectorAll('[data-score-scope]').forEach(b=>{b.classList.toggle('active',b.dataset.scoreScope===scoreScope);b.onclick=()=>{scoreScope=b.dataset.scoreScope;drawScore()}});
  }
  drawScore();
  const columns=[['name','基金产品 / 代表份额'],['R','综合分'],['P','收益分'],['Q','风险分'],['size','规模<br>亿元'],['annual1','近1年<br>年化收益'],['annual3','近3年<br>年化收益'],['sharpe','近3年<br>夏普'],['mdd','近5年<br>最大回撤'],...(isManager?[['start','任职区间'],['years','任职<br>年限'],['tenure','任职<br>年化回报'],['total','任职<br>累计回报'],['tenure_excess','任职期<br>同类超额'],['tenure_vol','任职期<br>年化波动'],['tenure_sharpe','任职期<br>夏普'],['tenure_mdd','任职期<br>最大回撤']]:[['manager','现任经理']])];
  const observed=r=>(performance[r.f.id]||[]).find(m=>m.id===entity.id&&m.start_date===r.a?.start_date)?.metrics||{};
  const value=(r,key)=>({tenure_excess:observed(r).excess,tenure_vol:observed(r).vol,tenure_sharpe:observed(r).sharpe,tenure_mdd:observed(r).mdd,name:r.f.name,R:r.f.R,P:r.f.P,Q:r.f.Q,size:r.f.size,annual1:r.f.metrics?.['1y']?.annual,annual3:r.f.metrics?.['3y']?.annual,sharpe:r.f.metrics?.['3y']?.sharpe,mdd:r.f.metrics?.['5y']?.mdd,start:r.a?.start_date,years:tenure(r.a).years,tenure:tenure(r.a).annual,total:r.a?.return,manager:r.f.manager})[key];
  function draw(){
   let rows=isManager?entity.appointments.filter(a=>tab==='current'?a.is_current:!a.is_current).map(a=>({f:model.byId.get(a.fund_id),a})):entity.products.map(f=>({f}));
   rows=rows.filter(r=>(filter==='all'||r.f.type===filter)&&matchesFund(r.f,query));
   rows.sort((a,b)=>{const x=value(a,sort),y=value(b,sort);if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==='number'?x-y:String(x).localeCompare(String(y),'zh-CN'))*(descending?-1:1)||a.f.code.localeCompare(b.f.code)});
   const total=Math.max(1,Math.ceil(rows.length/15));page=Math.min(page,total);
   document.querySelector('#entity-count').textContent=`${unique(rows.map(r=>r.f)).length} 只产品`;
   document.querySelector('#entity-table-head').innerHTML='<tr>'+columns.map(([key,label])=>`<th><button data-entity-sort="${key}">${label}${sort===key?(descending?' ↓':' ↑'):''}</button></th>`).join('')+'</tr>';
   document.querySelector('#entity-table-body').innerHTML=rows.slice((page-1)*15,page*15).map(r=>'<tr>'+columns.map(([key])=>{
    const f=r.f,v=value(r,key);let content;
    if(key==='name')content=link('fund',f.id,f.name)+`<small>${esc(f.code)} · ${esc(f.type)}${f.type==='一级债基'?'':' · '+esc(f.style)}</small>`;
    else if(['R','P','Q'].includes(key))content=valid(v)?`<strong class="grade-text-${projectGrade(v)}">${scoreDisplay(v)}</strong><span class="entity-rating grade-${projectGrade(v)}">${projectRating(v)}</span>`:'—';
    else if(key==='manager')content=(byProduct.get(f.id)||[]).map(m=>link('manager',m.id,m.name)).join('、')||esc(f.manager);
    else if(key==='start')content=esc(r.a?.start_date)+`<small>至 ${r.a?.is_current?'今':esc(r.a?.end_date)}</small>`;
    else if(key==='size')content=num(valid(v)?v/1e8:null);
    else if(['annual1','annual3','mdd','tenure','total','tenure_excess','tenure_vol','tenure_mdd'].includes(key))content=pct(v);
    else content=num(v);
    const metric=key.startsWith('tenure_')?observed(r):key==='annual1'?f.metrics?.['1y']:['annual3','sharpe'].includes(key)?f.metrics?.['3y']:key==='mdd'?f.metrics?.['5y']:null;
    return `<td${metric?` title="${esc(metric.start)} 至 ${esc(metric.end)}"`:''}>${content}</td>`;
   }).join('')+'</tr>').join('')||`<tr><td colspan="${columns.length}" class="empty">暂无匹配产品</td></tr>`;
   host.querySelectorAll('[data-entity-sort]').forEach(b=>b.onclick=()=>{const k=b.dataset.entitySort;if(sort===k)descending=!descending;else{sort=k;descending=!['name','start','manager','mdd'].includes(k)}page=1;draw()});
   renderPagination(host.querySelector('#entity-pages'),{page,totalPages:total,summary:`${rows.length} 条${isManager?'任职':'产品'}记录`,onChange:n=>{page=n;draw()}});
  }
  host.querySelectorAll('[data-entity-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.entityTab;page=1;host.querySelectorAll('[data-entity-tab]').forEach(x=>x.classList.toggle('active',x===b));draw()});
  host.querySelectorAll('[data-entity-type]').forEach(b=>b.onclick=()=>{filter=b.dataset.entityType;page=1;host.querySelectorAll('[data-entity-type]').forEach(x=>x.classList.toggle('active',x===b));draw()});
  host.querySelector('#entity-search').oninput=e=>{query=e.target.value.trim().toLowerCase();page=1;draw()};draw();
 }catch(e){if(ctx.isActive())showFailure(host,e,()=>mountEntity(ctx,type,id))}
}
