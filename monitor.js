import {resource,readJSON,saveLocal} from './resources.js';
import {monitorTemplate} from './monitor-template.js';
import {renderPagination} from './pagination.js';
export async function mountMonitor(host,{seed,toast,navigate,isActive}){
 const snapshot=await resource('pro-data/monitor.json',{retain:true,timeout:180000});
 if(!isActive())return;
 host.innerHTML=monitorTemplate;
 const pane=host.querySelector('#monitor-pane'),controller=new AbortController();
 const $=s=>pane.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>typeof v==='number'&&Number.isFinite(v), num=(v,n=2)=>finite(v)?v.toFixed(n):'—', pct=v=>finite(v)?(v*100).toFixed(2)+'%':'—', sign=(v,n=2)=>finite(v)?(v>0?'+':'')+v.toFixed(n):'—';
const safeURL=u=>/^https?:\/\//i.test(u||'')?esc(u):'#', link=(u,t)=>`<a href="${safeURL(u)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>`;
const KEY='bond-monitor-edition-v1', DAY=86400000;
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let D,F,byId,state,tab='events',page=1,filter={scope:'mine',kind:'全部',days:'180',status:'全部'},activeEvents=[];
const current=()=>state.portfolios.find(p=>p.id===state.active), holdings=()=>current().holdings.map(h=>({...h,f:byId.get(h.id)})).filter(h=>h.f);
let persisted='',sourceText=null,writeError=false,detailsToken=0,preview=null;
function storageIssue(message,backup=null){
 writeError=true;
 let bar=$('#monitor-storage');
 if(!bar){
   bar=document.createElement('div');bar.id='monitor-storage';bar.setAttribute('role','alert');
   pane.querySelector('#monitor-body').prepend(bar);
 }
 bar.textContent=message;
 const action=(label,handler)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=handler;bar.appendChild(b)};
 if(backup!==null)action('导出原记录',()=>download('持仓监测原记录_'+today()+'.json',backup,true));
 action('导出当前记录',()=>download('持仓监测记录_'+today()+'.json',state));
 action('重新载入',()=>{if(confirm('将重新读取本机记录。当前页面的修改可先导出备份，确定继续？'))location.reload()});
}
function storageConflict(){
 storageIssue('其他窗口已更新监测记录。当前修改仅保留在本页。');
}
function snapshotForStorage(){
 if(!preview)return state;
 const draft=state.portfolios.find(p=>p.id===preview.id);
 if(!draft||JSON.stringify(draft)!==preview.initial||state.tasks.some(t=>t.portfolio===preview.id)){
   preview=null;portfolios();return state;
 }
 return {...state,active:state.active===preview.id?preview.previous:state.active,
     portfolios:state.portfolios.filter(p=>p.id!==preview.id)};
}
function save(){
 const record=snapshotForStorage(),value=JSON.stringify(record);
 if(writeError)return false;
 if(value===persisted)return true;
 try{
   if(localStorage.getItem(KEY)!==sourceText){storageConflict();return false}
 }catch{storageIssue('本机存储不可用，请导出当前记录。');return false}
 if(!saveLocal(KEY,record)){storageIssue('本机保存失败，请导出当前记录。');return false}
 persisted=sourceText=value;return true;
}
function modal(title,html){$('#dialog-title').textContent=title;$('#dialog-body').innerHTML=html;if(!$('#dialog').open)$('#dialog').showModal();}
function close(){$('#dialog').close();}
$('#close').onclick=close;
function chart(points,full=false,range=null){
 const w=full?480:108,h=full?170:30,p=full?25:2,valid=points.filter(x=>finite(x[1]));
 if(valid.length<2)return '<span class="muted">数据待补充</span>';
 const lo=range?range[0]:Math.min(...valid.map(x=>x[1])), hi=range?range[1]:Math.max(...valid.map(x=>x[1])), spread=hi-lo||1;
 const min=Date.parse(points[0][0]), max=Date.parse(points.at(-1)[0]), x=d=>p+(Date.parse(d)-min)/(max-min||1)*(w-p*2), y=v=>h-p-(v-lo)/spread*(h-p*2);
 let path='',previous=false;for(const [d,v] of points){if(!finite(v)){previous=false;continue;}path+=(previous?'L':'M')+x(d).toFixed(2)+','+y(v).toFixed(2);previous=true;}
 return `<svg ${full?'':'class="smallchart"'} viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(points[0][0])}至${esc(points.at(-1)[0])}趋势">${full?[0,.5,1].map(q=>`<path d="M${p},${p+q*(h-p*2)}H${w-p}" stroke="#e2ecf3"/><text x="${p}" y="${p+q*(h-p*2)-4}" fill="#6d8090" font-size="10">${num(hi-q*spread,spread<1?3:1)}</text>`).join(''):''}<path d="${path}" fill="none" stroke="#167caf" stroke-width="${full?2:1.7}"/>${full?valid.map(([d,v])=>`<circle cx="${x(d)}" cy="${y(v)}" r="2.5" fill="#167caf"><title>${esc(d)}：${num(v)}</title></circle>`).join(''):`<circle cx="${x(valid.at(-1)[0])}" cy="${y(valid.at(-1)[1])}" r="2" fill="#167caf"/>`}</svg>`;
}
function scoreSeries(f,key='R'){if(f.score_path&&key==='R')return f.score_path.flatMap(([d,v,gap])=>gap?[[d,null],[d,v]]:[[d,v]]);let last;return f.scores.flatMap(p=>{const pts=[];if(last&&last!==p.score_version)pts.push([p.signal_date,null]);pts.push([p.signal_date,p[key]]);last=p.score_version;return pts;});}
let eventKey='',cachedEvents=[],eventById=new Map();
const byCode=new Map();
function allEvents(){
 const currentKey=JSON.stringify([state.rules,state.companyEvents]);
 if(currentKey===eventKey)return cachedEvents;
 const list=[],r=state.rules;
 const add=(f,kind,date,title,detail,extra={})=>list.push({id:[f.id,kind,date,extra.key||''].join('|'),fund:f.id,company:f.company,kind,date,title,detail,...extra});
 for(const f of F){
  const sh=f.style_history,a=sh.at(-2),b=sh.at(-1);
  if(f.type!=='一级债基'&&a&&b){
   if(a.style!==b.style)add(f,'分类变化',b.pub,`${a.style} → ${b.style}`,`利率债占比 ${pct(a.rate)} → ${pct(b.rate)}；报告期 ${a.date} / ${b.date}`,{url:b.url,before:a,after:b});
   else if(Math.abs(b.rate-a.rate)*100+1e-9>=r.style)add(f,'风格变化',b.pub,`利率债占比${b.rate>a.rate?'上升':'下降'} ${num(Math.abs(b.rate-a.rate)*100,1)} 个百分点`,`${a.date} ${pct(a.rate)} → ${b.date} ${pct(b.rate)}`,{url:b.url,before:a,after:b});
  }
  const verified=D.verified_managers.find(x=>f.share_codes?.includes(x.code));
  if(verified)add(f,'经理变动',verified.date,verified.title,'公告已核验 · '+verified.published,{url:verified.url,key:'verified',source:verified.source});
  const grouped=new Map();
  for(const m of f.managers){for(const [key,label] of [['start_date','任职'],['end_date','离任']]){const day=m[key];if(!day||day>D.built||Date.parse(day)<Date.parse(D.built)-730*DAY||day===verified?.date)continue;if(key==='start_date'&&f.establishment_date&&Math.abs(Date.parse(day)-Date.parse(f.establishment_date))<=7*DAY)continue;const arr=grouped.get(day)||[];arr.push(m.name+label);grouped.set(day,arr);}}
  for(const [day,changes]of grouped)add(f,'经理变动',day,[...new Set(changes)].join('；'),'任职历史记录 · 可查看基金公告',{source:'原网页基金经理任职历史'});
  const dd=f.drawdown;
  if(dd&&dd.value*100+1e-9>=r.drawdown)add(f,'回撤关注',dd.date,`当前回撤 ${pct(dd.value)}`,`近一年观测高点 ${dd.peak_date}；阈值 ${r.drawdown}%`,{value:dd.value});
  const dc=f.duration_change;
  if(finite(dc.delta)&&Math.abs(dc.delta)+1e-9>=r.duration)add(f,'久期变化',dc.to,`5个交易日久期${dc.delta>0?'增加':'减少'} ${num(Math.abs(dc.delta))} 年`,`${dc.from} ${num(dc.before)} 年 → ${dc.to} ${num(dc.after)} 年`,{value:dc.delta});
  const s=f.scores.at(-1),prev=f.scores.at(-2);
  if(s&&prev&&s.score_version===prev.score_version&&finite(s.R)&&finite(prev.R)&&prev.R-s.R+1e-9>=r.score)add(f,'评分变化',s.signal_date,`综合分下降 ${num(prev.R-s.R,1)}`,`${prev.signal_date} ${num(prev.R,1)} → ${s.signal_date} ${num(s.R,1)}`);
 }
 for(const c of D.companies){if(c.state&&!['存续','在业','开业','正常'].includes(c.state))list.push({id:`company-state|${c.name}|${c.checked}|${c.state}`,company:c.name,kind:'公司状态',date:c.checked,title:'工商状态：'+c.state,detail:'企业状态查询 · 核准日期 '+(c.registered_update||'—'),source:c.source});}
 for(const c of D.companies)for(const e of c.events)list.push({id:`company|${c.name}|${e.date}|${e.category}`,company:c.name,kind:e.category==='媒体报道'?'公司舆情':'公司监管',date:e.date,title:e.title,detail:e.status,...e,kind:e.category==='媒体报道'?'公司舆情':'公司监管'});
 for(const e of state.companyEvents||[])list.push({...e,id:'manual|'+e.id,kind:'公司记录',detail:'人工录入 · '+e.detail});
 cachedEvents=list.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 eventKey=currentKey;eventById=new Map(cachedEvents.map(e=>[e.id,e]));
 return cachedEvents;
}
function selectedEvents(){const hs=holdings(),ids=new Set(hs.map(h=>h.id)),cs=new Set(hs.map(h=>h.f.company));return allEvents().filter(e=>(filter.scope==='all'||(e.fund?ids.has(e.fund):cs.has(e.company)))&&(filter.kind==='全部'||e.kind===filter.kind)&&(filter.days==='all'||Date.parse(e.date)>=Date.parse(D.built)-Number(filter.days)*DAY)&&(filter.status==='全部'||(state.records[e.id]?.status||'待跟进')===filter.status));}
function overview(){
 $('#rename').textContent=state.active===preview?.id?'保存监测':'重命名';
 $('#rename').classList.toggle('primary',state.active===preview?.id);
 const rows=holdings(),invested=rows.filter(h=>h.weight>0),weight=invested.reduce((s,h)=>s+h.weight,0),scoreDate=invested.flatMap(h=>h.f.scores.map(x=>x.signal_date)).sort().at(-1),durDate=D.duration_dates[1];
 const scored=rows.map(h=>({...h,s:h.f.scores.find(x=>x.signal_date===scoreDate)})),cover=scored.reduce((s,h)=>s+(finite(h.s?.R)?h.weight:0),0),durationCover=rows.reduce((s,h)=>s+(finite(h.f.duration_change.after)?h.weight:0),0);
 const ownedScores=scored.filter(h=>h.weight>0);
 const R=Math.abs(weight-100)<.01&&ownedScores.every(h=>finite(h.s?.R))?ownedScores.reduce((s,h)=>s+h.weight*h.s.R/100,0):null;
 const duration=Math.abs(weight-100)<.01&&invested.every(h=>finite(h.f.duration_change.after))?invested.reduce((s,h)=>s+h.weight*h.f.duration_change.after/100,0):null;
 const ids=new Set(rows.map(h=>h.id)),companies=new Set(rows.map(h=>h.f.company));
 const events=allEvents().filter(e=>(e.fund?ids.has(e.fund):companies.has(e.company))&&Date.parse(e.date)>=Date.parse(D.built)-30*DAY&&(state.records[e.id]?.status||'待跟进')==='待跟进');
 $('#overview').innerHTML=[['持仓产品',rows.length+' 只','权重合计 '+num(weight,1)+'%'],['近30日待跟进',events.length+' 项','查看待跟进事件 →'],['组合综合分',num(R,1),`${scoreDate||'—'} · 权重覆盖 ${num(cover,1)}%`],['组合高频久期',finite(duration)?num(duration)+' 年':'—',`${durDate} · 权重覆盖 ${num(durationCover,1)}%`],['工商核验',`${[...companies].filter(c=>D.companies.some(d=>d.name===c)).length} / ${companies.size}`,'已查询工商状态 / 持仓公司']].map(([a,b,c],i)=>{const tag=i===1?'button':'div';return `<${tag} class="stat"${i===1?' id="pending-30" type="button"':''}><span>${a}</span><strong>${b}</strong><small>${c}</small></${tag}>`}).join('');
 $('#pending-30').onclick=()=>{filter={scope:'mine',kind:'全部',days:'30',status:'待跟进'};page=1;tab='events';render();$('#workspace').scrollIntoView({block:'nearest'})};
 const ready=rows.length>0&&rows.length<=200&&Math.abs(weight-100)<.01;
 $('#analysis').setAttribute('aria-disabled',String(!ready));
 $('#analysis').onclick=e=>{if(!ready){e.preventDefault();toast(rows.length>200?'组合分析支持最多200只产品。':'请先在编辑持仓中将权重合计调整至100%。')}};
 $('#analysis').href='#portfolio='+encodeURIComponent(JSON.stringify({name:current().name,input:rows.map(h=>h.f.code+' '+h.weight+'%').join('\n'),weightMode:'custom',window:'1y'}));
 $('#scope-summary').textContent=`监测范围 ${D.coverage.products.toLocaleString()} 只`;
}
function portfolios(){ $('#portfolio').innerHTML=state.portfolios.map(p=>`<option value="${esc(p.id)}" ${p.id===state.active?'selected':''}>${p.id===preview?.id?'预览 · ':''}${esc(p.name)}</option>`).join('');}
function render(){save();overview();$('#workspace').dataset.area=tab;pane.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-selected',String(b.dataset.tab===tab));});({events:renderEvents,holdings:renderHoldings,companies:renderCompanies,tasks:renderTasks,sources:renderSources})[tab]();}
function renderEvents(){
 activeEvents=selectedEvents();const count=Math.max(1,Math.ceil(activeEvents.length/30));page=Math.min(page,count);
 $('#workspace').innerHTML=`<div class="filters">${[['scope','范围',[['mine','当前组合'],['all','全部基金']]],['kind','类别',['全部','分类变化','风格变化','经理变动','回撤关注','久期变化','评分变化','公司状态','公司监管','公司舆情','公司记录'].map(x=>[x,x])],['days','时间',[['30','近30日'],['180','近半年'],['365','近一年'],['all','全部记录']]],['status','状态',['全部','待跟进','已查看','已处理'].map(x=>[x,x])]].map(([k,t,opts])=>`<label>${t}<select data-filter="${k}">${opts.map(([v,s])=>`<option value="${v}" ${filter[k]===v?'selected':''}>${s}</option>`).join('')}</select></label>`).join('')}<span class="counter">${activeEvents.length} 项 · 事件日期排序</span></div><div class="table-wrap"><table><thead><tr><th>日期</th><th>基金 / 公司</th><th>类别</th><th>变化与结果</th><th>状态</th><th>跟进</th></tr></thead><tbody>${activeEvents.slice((page-1)*30,page*30).map(e=>{const f=byId.get(e.fund),rec=state.records[e.id];return `<tr><td class="nowrap">${esc(e.date)}</td><td>${f?`<button class="fund textbtn" data-detail="${f.id}">${esc(f.name)}</button><small>${f.code} · ${esc(f.type)}</small>`:`<b>${esc(e.company)}</b>`}</td><td><span class="badge ${['回撤关注','公司监管'].includes(e.kind)?'warn':''}">${e.kind}</span></td><td><div class="event-title">${esc(e.title)}</div><small>${esc(e.detail)}</small>${rec?.note?`<small>备注：${esc(rec.note)}</small>`:''}</td><td><span class="badge ${rec?.status==='已处理'?'good':''}">${esc(rec?.status||'待跟进')}</span></td><td><button data-event="${esc(e.id)}">详情</button></td></tr>`;}).join('')}</tbody></table></div>${!activeEvents.length?'<div class="empty">当前条件下暂无监测事件。可调整时间或查看持仓概览。</div>':''}<div class="monitor-pages"></div>`;
 $('[data-filter]').parentElement.parentElement.querySelectorAll('select').forEach(e=>e.onchange=()=>{filter[e.dataset.filter]=e.value;page=1;renderEvents();});
 renderPagination($('.monitor-pages'),{page,totalPages:count,summary:activeEvents.length+' 项事件',label:'监测事件分页',onChange:p=>{page=p;renderEvents()}});
 bindDetails();pane.querySelectorAll('[data-event]').forEach(b=>b.onclick=()=>eventDialog(b.dataset.event));
}
function bindDetails(){pane.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>detail(byId.get(b.dataset.detail)));}
function renderHoldings(){
 const rows=holdings();$('#workspace').innerHTML=`<div class="section-head"><h3>当前持仓</h3><span class="note">点击基金查看变化明细</span></div><div class="table-wrap"><table><thead><tr><th>基金产品</th><th class="num">权重</th><th class="num">综合分 R</th><th>评分变化</th><th class="num">当前回撤</th><th class="num">高频久期</th><th class="num">5日变化</th><th>最新分类</th><th>基金经理</th><th></th></tr></thead><tbody>${rows.map(({f,weight})=>{const s=f.scores.at(-1),p=f.scores.at(-2),h=f.hf.filter(x=>finite(x[1])).at(-1);return `<tr><td><button data-detail="${f.id}" class="fund textbtn">${esc(f.name)}</button><small>${f.code} · ${esc(f.type)}</small></td><td class="num">${num(weight,1)}%</td><td class="num">${num(s?.R,1)}<small>${s?.signal_date||'—'}</small></td><td>${s&&p&&s.score_version!==p.score_version?'<span class="badge">评分版本变化</span>':`${sign(finite(s?.R)&&finite(p?.R)?s.R-p.R:null,1)}`} ${chart(scoreSeries(f))}</td><td class="num">${pct(f.drawdown?.value)}<small>${f.drawdown?.date||'—'}</small></td><td class="num">${num(h?.[1])}<small>${h?.[0]||'暂无估计'}</small></td><td class="num">${sign(f.duration_change.delta)}<small>年</small></td><td>${esc(f.type==='一级债基'?'一级债基':f.style_history.at(-1)?.style||f.style)}<small>${f.style_history.at(-1)?.date||''}</small></td><td>${esc(f.managers.filter(m=>m.is_current).map(m=>m.name).join('、')||f.manager)}</td><td><button data-remove="${f.id}" aria-label="移除${esc(f.name)}">移除</button></td></tr>`;}).join('')}</tbody></table></div>${rows.length?'':'<div class="empty">通过上方搜索添加基金，或点击编辑持仓批量输入。</div>'}`;
 bindDetails();pane.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{current().holdings=current().holdings.filter(h=>h.id!==b.dataset.remove);render();toast('已移除，剩余权重可在编辑持仓中调整');});
}
async function detail(f){
 const token=++detailsToken;modal(f.name,'<p class="empty">正在载入历史走势…</p>');
 try{
  const history=await readJSON('pro-data/monitor/'+encodeURIComponent(f.id)+'.json?v='+snapshot.version,{retain:true});
  if(!isActive()||token!==detailsToken||!$('#dialog').open)return;
  showHistory({...f,...history});
 }catch(e){if(isActive()&&token===detailsToken&&$('#dialog').open)$('#dialog-body').textContent=e.message}
}
function showHistory(f){
 const latest=f.scores.at(-1),sh=f.style_history;modal(f.name,`<div class="section-head"><span class="note">${f.code} · ${esc(f.type)} · ${esc(f.company)}</span><a href="#fund=${encodeURIComponent(f.id)}" target="_blank">完整基金评价 ↗</a></div><div class="chart-grid"><div class="chart-card"><h3>综合分 R · ${num(latest?.R,1)}</h3>${chart(scoreSeries(f),true,[0,100])}<div class="chart-foot"><span>${f.scores[0]?.signal_date||''}</span><span>${latest?.signal_date||''}</span></div><p class="note">版本切换处单列观测 · 评分日 ${esc(latest?.signal_date||'—')}</p></div><div class="chart-card"><h3>复权净值 · 当前回撤 ${pct(f.drawdown?.value)}</h3>${chart(f.nav,true)}<div class="chart-foot"><span>${f.nav[0]?.[0]||''}</span><span>${f.nav.at(-1)?.[0]||''}</span></div><p class="note">周频观测；回撤高点 ${f.drawdown?.peak_date||'—'}</p></div><div class="chart-card"><h3>高频久期 / 年</h3>${chart(f.hf,true)}<div class="chart-foot"><span>${f.hf[0]?.[0]||''}</span><span>${f.hf.at(-1)?.[0]||''}</span></div><p class="note">${esc(f.hf_status||'暂无估计')}</p></div><div class="chart-card"><h3>利率债占比 · 季度持仓</h3>${chart(sh.map(x=>[x.date,x.rate*100]),true,[0,100])}<div class="chart-foot"><span>${sh[0]?.date||''}</span><span>${sh.at(-1)?.date||''}</span></div><p class="note">${f.type==='一级债基'?'一级债基按整体分类':'利率债占债券投资总额超过50%归为利率型'}；${sh.at(-1)?.pub||'—'} 披露</p></div></div><h3>基金经理任职</h3><div class="table-wrap"><table><thead><tr><th>经理</th><th>任职日期</th><th>离任日期</th><th>状态</th></tr></thead><tbody>${f.managers.map(m=>`<tr><td>${esc(m.name)}</td><td>${esc(m.start_date)}</td><td>${esc(m.end_date||'—')}</td><td>${m.is_current?'在任':'历任'}</td></tr>`).join('')}</tbody></table></div>`);
}
function eventDialog(id){allEvents();const e=eventById.get(id);if(!e)return;const rec=state.records[id]||{},f=byId.get(e.fund);modal('事件详情与跟进',`<span class="badge">${esc(e.kind)}</span><h3>${esc(e.title)}</h3><p>${esc(e.detail)}</p><dl class="fact-list"><dt>对象</dt><dd>${esc(f?.name||e.company)}</dd><dt>事件日期</dt><dd>${esc(e.date)}</dd><dt>证据</dt><dd>${e.url?link(e.url,e.source||'查看原文'):esc(e.source||'项目当前数据 · '+D.data_as_of)}</dd></dl>${e.before?`<div class="source-box">前期 ${e.before.date}，披露于 ${e.before.pub}；当期 ${e.after.date}，披露于 ${e.after.pub}</div>`:''}<div class="form-grid"><label>处理状态<select id="event-status">${['待跟进','已查看','已处理'].map(s=>`<option ${s===(rec.status||'待跟进')?'selected':''}>${s}</option>`).join('')}</select></label><label>下次复核日期<input id="event-due" type="date" value="${esc(rec.due||'')}"></label><label class="wide">处理备注<textarea id="event-note" rows="3">${esc(rec.note||'')}</textarea></label></div><div class="form-actions">${f?`<a class="button" href="https://fundf10.eastmoney.com/jjgg_${f.code}.html" target="_blank" rel="noopener noreferrer">基金公告 ↗</a><button id="event-fund">查看基金</button>`:''}<button class="primary" id="event-save">保存</button></div>`);
 $('#event-save').onclick=()=>{state.records[id]={status:$('#event-status').value,due:$('#event-due').value,note:$('#event-note').value,updated:new Date().toISOString(),title:e.title,fund:e.fund||null,company:e.company};close();render();toast('跟进记录已保存');};if(f)$('#event-fund').onclick=()=>{close();detail(f);};}
function renderCompanies(selected){
 const names=[...new Set([...holdings().map(h=>h.f.company),...D.companies.map(c=>c.name)])].sort();selected=names.includes(selected)?selected:names[0];
 const c=D.companies.find(c=>c.name===selected),fs=holdings().filter(h=>h.f.company===selected),manual=(state.companyEvents||[]).filter(e=>e.company===selected);
 $('#workspace').innerHTML=`<div class="section-head"><label>基金管理人 <select id="company">${names.map(n=>`<option ${n===selected?'selected':''}>${esc(n)}</option>`).join('')}</select></label><button id="add-company-event">录入核验记录</button></div><div class="company-grid"><div><h3>企业信息</h3><dl class="fact-list"><dt>登记状态</dt><dd>${esc(c?.state||'待查询')}</dd><dt>统一社会信用代码</dt><dd>${esc(c?.creditcode||'—')}</dd><dt>核准日期</dt><dd>${esc(c?.registered_update||'—')}</dd><dt>本次查询</dt><dd>${esc(c?.checked||'—')}</dd><dt>组合持仓</dt><dd>${fs.length} 只 · ${num(fs.reduce((s,h)=>s+h.weight,0),1)}%</dd></dl><div class="source-box"><h3>查询入口</h3>${link('https://www.csrc.gov.cn/','证监会监管信息')}<br>${link('https://www.gsxt.gov.cn/','国家企业信用信息公示系统')}<br>${link('https://www.qcc.com/web/search?key='+encodeURIComponent(selected),'企查查企业查询')}</div>${c?`<p class="note">${c.penalty_records===null?'工商状态已查询；监管与舆情尚待核验。':`企业接口返回行政处罚 ${c.penalty_records} 条、违规案例 ${c.violation_records} 条。基金年报披露的监管事项列于右侧。`}</p>`:'<p class="note">本公司尚待本轮核验，可录入公告及查询结果。</p>'}</div><div><h3>监管与舆情记录</h3><div class="timeline">${(c?.events||[]).map(e=>`<article><time>事件 ${e.date} · 披露 ${e.published}</time><b>${esc(e.title)}</b><span class="badge">${esc(e.category)}</span> ${esc(e.status)}<br>${link(e.url,e.source)}</article>`).join('')}${manual.map(e=>`<article><time>${e.date} · 人工录入</time><b>${esc(e.title)}</b>${esc(e.detail)}<br>${link(e.url,'查看依据')}</article>`).join('')}${!c?.events?.length&&!manual.length?'<p class="muted">暂无已核验记录</p>':''}</div></div></div>`;
 $('#company').onchange=e=>renderCompanies(e.target.value);$('#add-company-event').onclick=()=>{modal('公司核验记录',`<p>${esc(selected)}</p><div class="form-grid"><label>事件日期<input type="date" id="ce-date" value="${today()}" required></label><label>标题<input id="ce-title" required maxlength="160"></label><label class="wide">依据链接<input type="url" id="ce-url" placeholder="https://"></label><label class="wide">具体内容与处理进展<textarea rows="4" id="ce-text"></textarea></label></div><div class="form-actions"><button id="ce-save" class="primary">保存记录</button></div>`);$('#ce-save').onclick=()=>{const date=$('#ce-date').value,title=$('#ce-title').value.trim(),url=$('#ce-url').value.trim();if(!date||!title||!/^https?:\/\//.test(url)){toast('请填写日期、标题和有效依据链接');return;}state.companyEvents.push({id:crypto.randomUUID(),company:selected,date,title,url,detail:$('#ce-text').value,checked:D.built});save();close();renderCompanies(selected);toast('已保存人工核验记录');};};
}
function renderTasks(){const ids=new Set(holdings().map(h=>h.id)),cs=new Set(holdings().map(h=>h.f.company));const tasks=[...state.tasks.filter(t=>t.portfolio===state.active).map(t=>({...t,type:'计划复核'})),...Object.entries(state.records).filter(([id,r])=>r.due&&(ids.has(r.fund)||cs.has(r.company))).map(([id,r])=>({id:'event:'+id,date:r.due,title:r.title,done:r.status==='已处理',type:'事件复核'})),...holdings().filter(h=>h.f.next_open&&h.f.next_open>=today()).map(h=>({id:'open:'+h.id,date:h.f.next_open,title:h.f.name+' · 下一开放日',type:'产品日历',done:false}))].sort((a,b)=>a.date.localeCompare(b.date));
 $('#workspace').innerHTML=`<div class="section-head"><h3>复核与产品日历</h3><button id="add-task">添加复核事项</button></div><div class="table-wrap"><table><thead><tr><th>日期</th><th>事项</th><th>类型</th><th>状态</th><th></th></tr></thead><tbody>${tasks.map(t=>`<tr><td class="task-date">${esc(t.date)}</td><td>${esc(t.title)}</td><td>${t.type}</td><td>${t.done?'已完成':t.date<today()?'待复核':'待办'}</td><td>${t.type==='计划复核'?`<button data-task="${esc(t.id)}">${t.done?'恢复待办':'完成'}</button>`:t.type==='事件复核'?`<button data-task-event="${esc(t.id.slice(6))}">跟进</button>`:''}</td></tr>`).join('')}</tbody></table></div>${tasks.length?'':'<div class="empty">添加下一次复核日期，或从事件详情建立跟进事项。</div>'}<p class="note">页面内日历提醒 · 开放日期以当前产品资料为准</p>`;
 pane.querySelectorAll('[data-task]').forEach(b=>b.onclick=()=>{const t=state.tasks.find(t=>t.id===b.dataset.task);t.done=!t.done;save();renderTasks();});pane.querySelectorAll('[data-task-event]').forEach(b=>b.onclick=()=>eventDialog(b.dataset.taskEvent));
 $('#add-task').onclick=()=>{modal('添加复核事项',`<div class="form-grid"><label>复核日期<input id="task-date" type="date" value="${today()}"></label><label>事项<input id="task-title" maxlength="200" placeholder="例如：核对最新季报的持仓变化"></label></div><div class="form-actions"><button id="task-save" class="primary">保存</button></div>`);$('#task-save').onclick=()=>{if(!$('#task-date').value||!$('#task-title').value.trim()){toast('请填写日期和事项');return;}state.tasks.push({id:crypto.randomUUID(),portfolio:state.active,date:$('#task-date').value,title:$('#task-title').value.trim(),done:false});close();render();};};
}
function renderSources(){const c=D.coverage;$('#workspace').innerHTML=`<h3>监测范围</h3><div class="table-wrap"><table><thead><tr><th>监测项目</th><th>有效覆盖</th><th>采用的数据</th><th>实际口径</th></tr></thead><tbody>${[['净值与回撤',c.nav+' / '+c.products,'基金复权净值','周频 · 最近一年高点至最新值'],['久期变化',c.duration+' / '+c.products,'现行动态WLAD估计',D.duration_dates.join(' → ')+' · 同法两端点'],['风格变化',c.style+' 只纯债','已披露券种配置','相邻报告期 · 利率债占比及分类'],['经理变动',c.manager+' / '+c.products,'任职历史＋基金变更公告',D.verified_managers.length+' 只产品已查验变更公告'],['评分跟踪',c.score+' / '+c.products,'综合分、收益分与风险分','保留版本，跨版本另行标注'],['公司状态',c.company_checked+' / '+c.companies+' 家','同花顺快查','创金合信、南方、鹏华；其余待查询'],['公司舆情','1 家核验案例','新闻线索＋基金年度报告','事件日期、披露日期及整改进展']].map(row=>`<tr>${row.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="source-box"><h3>数据日期</h3><p>基金数据 ${esc(D.data_as_of)}　监测快照 ${esc(D.built)}　公司核实日期见各条记录。</p></div>`;}
function editHoldings(){modal('编辑组合持仓',`<p class="note">每行填写代码与权重，例如 005784 40%。关联份额合并为同一产品。</p><textarea id="holding-input" rows="9">${esc(holdings().map(h=>h.f.code+' '+h.weight+'%').join('\n'))}</textarea><div class="form-actions"><button id="equal">按输入基金等权</button><button id="hold-save" class="primary">保存权重</button></div>`);
 const parse=equal=>{const lines=$('#holding-input').value.trim().split(/\n/).filter(x=>x.trim()),result=new Map();for(const l of lines){const m=l.trim().match(/^(\d{6})(?:\.(?:OF|SZ|SH))?(?:[\s,，]+([0-9]+(?:\.[0-9]+)?)%?)?$/i);if(!m){toast('格式有误：'+l);return;}const f=byCode.get(m[1]);if(!f){toast('未匹配代码：'+m[1]);return;}const w=equal?1:Number(m[2]);if(!finite(w)||w<0||w>100){toast('请填写0到100之间的权重');return;}result.set(f.id,(result.get(f.id)||0)+w);}const hs=[...result].map(([id,weight])=>({id,weight}));if(equal&&hs.length)hs.forEach(h=>h.weight=100/hs.length);if(hs.length&&Math.abs(hs.reduce((s,h)=>s+h.weight,0)-100)>.01){toast('权重合计需要为100%');return;}current().holdings=hs;close();render();toast('组合持仓已保存');};$('#equal').onclick=()=>parse(true);$('#hold-save').onclick=()=>parse(false);}
function rules(){modal('监测设置',`<p class="note">以下为本版默认监测阈值，可按组合要求调整。</p><div class="form-grid">${[['drawdown','当前回撤 ≥（%）',.1,20,.1],['duration','5交易日久期变化绝对值 ≥（年）',.1,10,.1],['style','季度利率债占比变化 ≥（百分点）',1,100,1],['score','同版本综合分下降 ≥',1,100,1]].map(([k,t,min,max,step])=>`<label>${t}<input data-rule="${k}" type="number" min="${min}" max="${max}" step="${step}" value="${state.rules[k]}"></label>`).join('')}</div><div class="source-box">分类变化：纯债利率债占比跨越50%。<br>回撤：近一年复权周频观测高点至最新值的跌幅。<br>久期：同一方法下 ${D.duration_dates.join(' 与 ')} 两端点比较。<br>公司监管和经理变动按具体事件展示。</div><div class="form-actions"><button id="rules-save" class="primary">应用设置</button></div>`);$('#rules-save').onclick=()=>{const inputs=[...pane.querySelectorAll('[data-rule]')];if(inputs.some(i=>!i.checkValidity()||!i.value)){toast('请填写范围内的数值');return;}inputs.forEach(i=>state.rules[i.dataset.rule]=Number(i.value));close();page=1;render();toast('监测阈值已更新');};}
function search(){const q=$('#search').value.trim().toLowerCase(),box=$('#matches');if(!q){box.hidden=true;return;}const result=F.filter(f=>f.name.toLowerCase().includes(q)||f.share_codes?.some(c=>c.includes(q))||f.code.includes(q)||f.id.toLowerCase().includes(q)).slice(0,12);box.innerHTML=result.length?result.map(f=>`<button data-add="${f.id}">${esc(f.name)}<small>${f.code} · ${esc(f.type)} · ${esc(f.style)} ${current().holdings.some(h=>h.id===f.id)?'· 已在组合':''}</small></button>`).join(''):'<div class="empty">暂无匹配基金</div>';box.hidden=false;box.querySelectorAll('button').forEach(b=>b.onclick=()=>{if(current().holdings.some(h=>h.id===b.dataset.add)){toast('该产品已在组合中');return;}current().holdings.push({id:b.dataset.add,weight:0});box.hidden=true;$('#search').value='';tab='holdings';render();toast('已添加，当前权重0%；可在编辑持仓中分配权重');});}
function download(name,data,raw=false){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([raw?data:JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function validState(s){
 const array=Array.isArray,str=x=>typeof x==='string',id=x=>str(x)&&/^[a-zA-Z0-9._-]{1,100}$/.test(x);
 const date=x=>str(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x));
 const object=x=>x!==null&&typeof x==='object'&&!array(x);
 return object(s)&&s.version===1&&array(s.portfolios)&&s.portfolios.length>0&&
    new Set(s.portfolios.map(p=>p?.id)).size===s.portfolios.length&&
    s.portfolios.every(p=>object(p)&&id(p.id)&&str(p.name)&&array(p.holdings)&&p.holdings.every(h=>object(h)&&byId.has(h.id)&&finite(h.weight)&&h.weight>=0&&h.weight<=100)&&new Set(p.holdings.map(h=>h.id)).size===p.holdings.length)&&
    s.portfolios.some(p=>p.id===s.active)&&object(s.rules)&&['drawdown','duration','style','score'].every(key=>finite(s.rules[key])&&s.rules[key]>0)&&
    object(s.records)&&Object.values(s.records).every(r=>object(r)&&str(r.status)&&(!r.due||date(r.due)))&&
    array(s.tasks)&&s.tasks.every(t=>object(t)&&id(t.id)&&str(t.title)&&date(t.date)&&id(t.portfolio))&&
    array(s.companyEvents)&&s.companyEvents.every(e=>object(e)&&id(e.id)&&str(e.title)&&str(e.company)&&date(e.date)&&str(e.url)&&/^https?:\/\//i.test(e.url));
}
function useSeed(){
 if(!seed)return;
 const products=seed.rows.map(r=>({id:r.id,weight:r.weight*100}));
 if(!products.length||products.some(r=>!byId.has(r.id)||!finite(r.weight)||r.weight<=0)||Math.abs(products.reduce((s,r)=>s+r.weight,0)-100)>.01){
   toast('监测目录或权重与已应用组合不一致，请核对持仓后重试。');return;
 }
 const weights=new Map(products.map(r=>[r.id,r.weight]));
 const existing=state.portfolios.find(p=>p.holdings.length===products.length&&p.holdings.every(h=>weights.has(h.id)&&Math.abs(h.weight-weights.get(h.id))<1e-7));
 if(existing){
   state.active=existing.id;tab=seed.preview?'events':'holdings';
   if(!seed.preview)toast('已定位到相同持仓的监测组合。');
   return;
 }
 let name=seed.name,number=1;
 while(state.portfolios.some(p=>p.name===name))name=seed.name+' '+(++number);
 const next={id:crypto.randomUUID(),name,holdings:products};
 if(seed.preview)preview={id:next.id,previous:state.active,initial:JSON.stringify(next)};
 state.portfolios.push(next);state.active=next.id;
 if(seed.preview){tab='events';return}
 tab='holdings';
 if(save())toast('已加入监测 · '+products.length+' 只基金');
}
async function init(){
 D=snapshot.data;F=D.funds;byId=new Map(F.map(f=>[f.id,f]));
 for(const f of F)for(const code of [f.code,...(f.share_codes||[]),f.id.split('.')[0]])if(!byCode.has(code))byCode.set(code,f);
 const demo=['005784','019700','008951'].map(c=>F.find(f=>f.code===c||f.share_codes?.includes(c))).filter(f=>f&&f.type!=='一级债基');
 state={version:1,active:'demo',portfolios:[{id:'demo',name:'纯债演示组合',holdings:demo.map(f=>({id:f.id,weight:100/demo.length}))}],rules:{drawdown:1,duration:1,style:20,score:15},records:{},tasks:[],companyEvents:[]};
 $('#stamp').textContent='监测数据 '+D.built+' · 基金数据 '+D.data_as_of;
 try{
   const raw=sourceText=localStorage.getItem(KEY);
   if(raw!==null){
     const saved=JSON.parse(raw);
     if(!validState(saved))throw Error('记录需核对');
     state=saved;persisted=JSON.stringify(saved);
   }
 }catch{storageIssue(sourceText===null?'本机存储不可用，请导出当前记录。':'本机记录格式或持仓代码待核对，原记录已保留。',sourceText)}
 window.addEventListener('storage',event=>{
   if((event.key===KEY||event.key===null)&&event.newValue!==sourceText)storageConflict();
 },{signal:controller.signal});
 $('#to-analysis').onclick=()=>{
    if(!seed&&$('#analysis').getAttribute('aria-disabled')==='false')$('#analysis').click();
    else navigate('portfolio');
 };
 useSeed();portfolios();render();
 $('#portfolio').onchange=e=>{state.active=e.target.value;page=1;filter.scope='mine';render();};$('#search').oninput=search;$('#search').onkeydown=e=>{if(e.key==='Escape')$('#matches').hidden=true;if(e.key==='Enter')$('#matches button')?.click();};document.addEventListener('click',e=>{if(!e.target.closest('.search'))$('#matches').hidden=true;},{signal:controller.signal});
 pane.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render();});$('#edit-holdings').onclick=editHoldings;$('#rules').onclick=rules;
 const naming=isNew=>{modal(isNew?'新建组合':'组合名称',`<label>名称 <input id="portfolio-name" maxlength="60" value="${isNew?'':esc(current().name)}"></label><div class="form-actions"><button id="name-save" class="primary">保存</button></div>`);$('#name-save').onclick=()=>{const name=$('#portfolio-name').value.trim();if(!name){toast('请填写组合名称');return;}if(isNew){const p={id:crypto.randomUUID(),name,holdings:[]};state.portfolios.push(p);state.active=p.id;}else {current().name=name;if(preview?.id===state.active)preview=null;}close();portfolios();render();};};$('#new-portfolio').onclick=()=>naming(true);$('#rename').onclick=()=>naming(false);
 $('#export').onclick=()=>download('持仓监测记录_'+today()+'.json',state);$('#import').onclick=()=>$('#import-file').click();$('#import-file').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>8388608)throw Error('记录文件超过8 MB');const s=JSON.parse(await file.text());if(!isActive())return;if(!validState(s))throw new Error('文件结构或基金代码有误');modal('导入监测记录','<p>将导入 '+s.portfolios.length+' 个组合和 '+s.tasks.length+' 个复核事项，替换当前记录。</p><div class="form-actions"><button id="backup-old">导出当前记录</button><button id="import-confirm" class="primary">确认导入</button></div>');
 let previous;
 try{previous=localStorage.getItem(KEY)}catch{previous=sourceText}
 $('#backup-old').onclick=()=>previous===null?$('#export').click():download('持仓监测原记录_'+today()+'.json',previous,true);
 $('#import-confirm').onclick=()=>{
   sourceText=previous;persisted='';preview=null;state=s;writeError=false;page=1;tab='events';
   close();$('#monitor-storage')?.remove();portfolios();render();
   if(!writeError)toast('监测记录已导入');
 };}catch(err){toast('导入失败：'+err.message);}finally{e.target.value='';}};
 window.monitorAudit={events:allEvents,data:D,state:()=>state,drawdown:()=>D.funds.find(f=>f.code==='005784')?.drawdown};
}
await init();
return {version:snapshot.version,runId:D.run_id,dispose(){detailsToken++;controller.abort();if($('#dialog')?.open)close();delete window.monitorAudit}};
}
