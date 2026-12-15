import {renderPagination} from './pagination.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null?'—':Number(v).toFixed(1);
import {resource,readJSON} from './resources.js';
export function rankRows(rows){return rows.map((r,i)=>({id:r[0],code:r[1],name:r[2],R:r[3],P:r[4],Q:r[5],rank:r[6]??i+1}));}
export function compareLists(oldRows,newRows,count){
 const old=count==='all'?oldRows:oldRows.slice(0,count),now=count==='all'?newRows:newRows.slice(0,count),oldIds=new Set(old.map(r=>r.id)),newIds=new Set(now.map(r=>r.id));
 return {current:now,entered:now.filter(r=>!oldIds.has(r.id)),exited:old.filter(r=>!newIds.has(r.id)),retained:now.filter(r=>oldIds.has(r.id))};
}
export function csvText(rows){return '\uFEFF'+rows.map(row=>row.map(v=>{let s=String(v??'');if(/^[=+@\-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');}
function download(name,rows){const url=URL.createObjectURL(new Blob([csvText(rows)],{type:'text/csv;charset=utf-8;'})),a=document.createElement('a');a.href=url;a.download=name+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function allPeriods(info) {
 const response=await fetch('data/'+info.file.replace(/\.json\.gz$/,'.pack')+'?v='+encodeURIComponent(info.sha256));
 if(!response.ok)throw Error('全期名单暂时无法读取，请重试。');
 const bytes=globalThis.DecompressionStream
    ?await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    :(await import('./vendor/pako.esm.mjs')).ungzip(new Uint8Array(await response.arrayBuffer())).slice().buffer;
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 const sha=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 if(sha!==info.sha256)throw Error('名单已有更新，请刷新后重新导出。');
 return JSON.parse(new TextDecoder().decode(bytes)).snapshots;
}

export function mountSelectionHistory(host,ctx,{inline=false}={}){
 host.className=inline?'selection-history history-inline':'selection-history';
 host.innerHTML=inline?'<h3>历史选基名单与变化</h3><section class="history-workspace" aria-label="历史选基名单与变化"></section>':'<div class="history-nav" role="tablist" aria-label="基金筛选视图"><button type="button" role="tab" aria-selected="true" data-history-view="list">基金列表</button><button type="button" role="tab" aria-selected="false" data-history-view="history">历史名单与变化</button></div><section class="history-workspace" hidden></section>';
 const availableFunds=new Set(ctx.funds.map(f=>f.id));
 const panel=host.querySelector('section');let manifest,version,payload,scope='pure_all',frequency='week',count=30,current='',previous='',tab='current',page=1,query='',generation=0;
 async function openHistory(){
  panel.innerHTML='<p role="status">正在读取历史名单…</p>';
  try{
   const response=await resource('pro-data/selection.json');
   manifest=response.data;version=response.version;
   if(host.isConnected)await load();
  }catch(e){panel.innerHTML=`<p role="status">${esc(e.message)}</p>`;manifest=null;const retry=document.createElement('button');retry.textContent='重新加载';retry.onclick=openHistory;panel.append(retry)}
 }
 let observer;
 if(inline){
   panel.innerHTML='<p class="pro-history-idle">滚动至此处查看历史名单</p>';
   observer=new IntersectionObserver(entries=>{
     if(entries.some(e=>e.isIntersecting)&&host.isConnected){observer.disconnect();openHistory()}
   },{rootMargin:'480px 0px'});
   observer.observe(host);
 }
 else host.querySelectorAll('[data-history-view]').forEach(b=>b.onclick=()=>{
  const active=b.dataset.historyView==='history';
  host.querySelectorAll('[role=tab]').forEach(t=>t.setAttribute('aria-selected',String(t===b)));
  panel.hidden=!active;
  document.querySelectorAll('.sv3-filters,.sv3-results').forEach(el=>el.hidden=active);
  if(active&&!manifest)openHistory();
 });
 async function load(){
  const token=++generation;
  chooseDates();if(!previous)tab='current';
  panel.setAttribute('aria-busy','true');
  if(!payload)panel.innerHTML='<p role="status">正在读取评分历史…</p>';
  try{
    const params=new URLSearchParams({scope,current,previous,count,v:version});
    const data=await readJSON('pro-data/selection/pair.json?'+params,{retain:true});
    if(token!==generation||!host.isConnected)return;
    payload=data;render();
  }catch(e){
    if(token!==generation||!host.isConnected)return;
    panel.innerHTML='<p role="status">'+esc(e.message)+' <button type="button">重新加载</button></p>';
    panel.querySelector('button').onclick=openHistory;
  }finally{if(token===generation)panel.removeAttribute('aria-busy')}
 }
 function periods(){return manifest.scopes[scope].periods[frequency];}
 function chooseDates(){const dates=periods().map(p=>p.date);if(!dates.includes(current))current=dates.at(-1)||'';const earlier=dates.filter(d=>d<current);if(!earlier.includes(previous))previous=earlier.at(-1)||'';page=1;}
 function periodLabel(p){const name=frequency==='week'?p.date:frequency==='month'?p.period:p.period.replace('Q','年 Q');return name+(!p.complete&&frequency!=='week'?' · 截至'+p.date.slice(5):'');}
 function data(){const old=rankRows(payload.snapshots[previous]||[]),now=rankRows(payload.snapshots[current]||[]);return {old,now,...compareLists(old,now,count)};}
 function exportRows(rows,date,base,oldMap,status){return rows.map(r=>[manifest.scopes[scope].label,{week:'周',month:'月',quarter:'季度'}[frequency],date,base||'',r.rank,"'"+r.code,r.name,r.R==null?'':+r.R.toFixed(4),r.P==null?'':+r.P.toFixed(4),r.Q==null?'':+r.Q.toFixed(4),oldMap.get(r.id)?.rank??'',oldMap.has(r.id)&&r.rank!=null?oldMap.get(r.id).rank-r.rank:'',status]);}
 const headers=['基金范围','频率','评分日期','比较评分日期','排名','基金代码','基金名称','综合分R','收益分P','风险分Q','上期排名','名次变化','名单状态'];
 function render(){
  const d=data(),hasPrevious=!!previous,oldMap=new Map(d.old.map(r=>[r.id,r])),newMap=new Map(d.now.map(r=>[r.id,r])),entered=new Set(d.entered.map(r=>r.id));
  panel.innerHTML=`<div class="history-toolbar"><label>范围<select data-h="scope" aria-label="历史名单基金范围">${Object.entries(manifest.scopes).map(([k,v])=>`<option value="${k}" ${k===scope?'selected':''}>${esc(v.label)}</option>`).join('')}</select></label><label>频率<select data-h="frequency" aria-label="名单频率">${[['week','周'],['month','月'],['quarter','季度']].map(([k,v])=>`<option value="${k}" ${k===frequency?'selected':''}>${v}</option>`).join('')}</select></label><label>数量<select data-h="count" aria-label="历史选基数量">${[30,60,100,'all'].map(n=>`<option value="${n}" ${n===count?'selected':''}>${n==='all'?'全部已评分':n+'只'}</option>`).join('')}</select></label><label>当期<select data-h="current" aria-label="当期名单日期">${[...periods()].reverse().map(p=>`<option value="${p.date}" ${p.date===current?'selected':''}>${periodLabel(p)}</option>`).join('')}</select></label><label>对比<select data-h="previous" aria-label="对比名单日期" ${hasPrevious?'':'disabled'}>${periods().filter(p=>p.date<current).reverse().map(p=>`<option value="${p.date}" ${p.date===previous?'selected':''}>${periodLabel(p)}</option>`).join('')||'<option>首期</option>'}</select></label></div>
  <div class="history-caption">综合分 R 排序 <span>当期评分 ${current}${previous?' · 比较评分 '+previous:''}</span><span title="按所选频率取每期最后一个已有评分快照；日期为实际评分日。">${periods().length} 个可用期次</span></div>
  <div class="history-summary">${[['当期入选',d.current.length],['保留',hasPrevious?d.retained.length:'—'],['新进入',hasPrevious?d.entered.length:'—'],['退出',hasPrevious?d.exited.length:'—'],['替换比例',hasPrevious&&d.current.length?(100*d.entered.length/d.current.length).toFixed(1)+'%':'—']].map(([k,v])=>`<div><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>
  <div class="history-actions"><div class="history-tabs">${[['current','当期完整名单'],['entered','新进入'],['exited','退出'],['retained','保留']].map(([k,v])=>`<button data-h-tab="${k}" class="${k===tab?'active':''}" ${!hasPrevious&&k!=='current'?'disabled':''}>${v}</button>`).join('')}</div><div class="history-search"><input type="search" aria-label="查找名单中的基金" placeholder="查找代码或基金名称" value="${esc(query)}"></div><div class="history-exports"><button data-export="current">导出当期名单</button><button data-export="changes" ${hasPrevious?'':'disabled'}>导出变化</button><button data-export="all" title="导出当前范围、数量和频率下的全部期次名单">导出全部期次</button></div></div><div class="history-table-wrap"><table><thead><tr><th>${tab==='exited'?'上期排名':'排名'}</th><th>基金名称 / 代码</th><th>${tab==='exited'?'上期综合分':'综合分'}</th><th>${tab==='exited'?'上期收益分':'收益分'}</th><th>${tab==='exited'?'上期风险分':'风险分'}</th><th>较上期</th><th>综合分变化</th><th>名单状态</th></tr></thead><tbody></tbody></table></div><div class="history-pages"></div>`;
  panel.querySelectorAll('[data-h]').forEach(el=>el.onchange=async()=>{const key=el.dataset.h;if(key==='scope'){scope=el.value;await load();return;}if(key==='frequency')frequency=el.value;if(key==='count')count=el.value==='all'?'all':+el.value;if(key==='current')current=el.value;if(key==='previous')previous=el.value;await load();});
  panel.querySelectorAll('[data-h-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.hTab;page=1;render();});
  panel.querySelector('input[type=search]').oninput=e=>{query=e.target.value;page=1;renderTable();};
  panel.querySelectorAll('[data-export]').forEach(b=>b.onclick=async()=>{
   const kind=b.dataset.export,token=generation;
   if(panel.getAttribute('aria-busy')==='true')return;
   let rows=[];if(kind==='current')rows=exportRows(d.current,current,previous,oldMap,'当期');else if(kind==='changes')rows=[...exportRows(d.entered,current,previous,oldMap,'新进入'),...exportRows(d.exited.map(r=>newMap.get(r.id)||{...r,rank:null,R:null,P:null,Q:null}),current,previous,oldMap,'退出')];else{
    b.disabled=true;let full;
    try{full=await allPeriods(manifest.scopes[scope])}
    catch(error){ctx.toast(error.message);return}
    finally{b.disabled=false}
    if(token!==generation||!b.isConnected)return;
    let last='';for(const p of periods()){const currentRows=rankRows(full[p.date]||[]),priorRows=rankRows(full[last]||[]),list=count==='all'?currentRows:currentRows.slice(0,count);rows.push(...exportRows(list,p.date,last,new Map(priorRows.map(r=>[r.id,r])),'当期'));last=p.date;}}download(`${manifest.scopes[scope].label}_${count==='all'?'全部':count+'只'}_${{week:'周',month:'月',quarter:'季度'}[frequency]}_${kind==='all'?'全部期次':current+'_'+(kind==='changes'?'变化':'名单')}`,[headers,...rows]);});
  function renderTable(){let rows=d[tab].filter(r=>!query||r.code.includes(query)||r.name.includes(query));page=Math.min(page,Math.max(1,Math.ceil(rows.length/15)));panel.querySelector('tbody').innerHTML=rows.slice((page-1)*15,page*15).map(r=>{const before=oldMap.get(r.id),after=newMap.get(r.id),movement=tab==='exited'?null:before?before.rank-r.rank:null,diff=before&&after?after.R-before.R:null;return `<tr><td>${r.rank}</td><td><div class="history-fund">${availableFunds.has(r.id)?`<button data-fund="${esc(r.id)}">${esc(r.name)}</button>`:`<span>${esc(r.name)}</span>`}<small>${esc(r.code)}</small></div></td><td><strong>${num(r.R)}</strong></td><td>${num(r.P)}</td><td>${num(r.Q)}</td><td class="${movement>0?'history-up':movement<0?'history-down':''}">${movement==null?'—':movement===0?'持平':(movement>0?'↑ ':'↓ ')+Math.abs(movement)}</td><td class="${diff>0?'history-up':diff<0?'history-down':''}">${diff==null?'—':(diff>0?'+':'')+num(diff)}</td><td><span class="history-status ${tab==='exited'?'exited':entered.has(r.id)?'entered':''}">${!hasPrevious?'首期':tab==='exited'?'退出':entered.has(r.id)?'新进入':'保留'}</span></td></tr>`;}).join('')||'<tr><td colspan="8">当前条件下暂无基金</td></tr>';panel.querySelectorAll('[data-fund]').forEach(b=>b.onclick=()=>ctx.open(b.dataset.fund));renderPagination(panel.querySelector('.history-pages'),{page,totalPages:Math.max(1,Math.ceil(rows.length/15)),summary:`共 ${rows.length} 只`,label:'历史名单分页',onChange:n=>{page=n;renderTable();}});}
  renderTable();
 }
 return ()=>{generation++;observer?.disconnect()};
}
