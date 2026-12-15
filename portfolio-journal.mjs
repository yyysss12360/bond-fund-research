import {scoreTracking,scoreChange} from './portfolio-score-tracking.mjs';
import {observations,sinceEntry} from './holding-analysis.mjs';
import {portfolioHistory,portfolioDurationEvidence} from './diagnostic-data.js';
import {safe,percent,number,pp,table} from './tracking-display.mjs';
const prefix='bond-portfolio-follow-v1/';
const scope=name=>prefix+encodeURIComponent(name)+'/';
const dateKey=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function recordKeys(warn) {
  try{
    return Object.keys(localStorage).filter(key=>{
      if(!key.startsWith(prefix))return false;
      try{return !!decodeURIComponent(key.slice(prefix.length).split('/')[0]);}
      catch{warn();return false;}
    });
  }catch{warn();return [];}
}
function read(key,warn) {
  try{
    const raw=localStorage.getItem(key);
    return raw===null?null:JSON.parse(raw);
  }catch{warn();return null;}
}
function latestDurations(points,end){
  let last=null,previous=null;
  for(const p of points||[]){
    if(!(p.date<=end&&Number.isFinite(p.value)))continue;
    if(!last||p.date>=last.date){previous=last;last=p;}
    else if(!previous||p.date>=previous.date)previous=p;
  }
  return [previous,last].filter(Boolean);
}
const dayDifference=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const lastAt=(arr,date,key)=>arr.filter(x=>x[key]&&x[key]<=date).sort((a,b)=>a[key].localeCompare(b[key])).at(-1);
const opLabel=v=>({Open:'开放',Close:'关闭',Closed:'关闭',Limited:'限额',Suspend:'暂停',Suspended:'暂停'}[v]||v);
const diff=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null;
const signed=(v,n=1)=>{if(!Number.isFinite(v))return '—';const rounded=Number(v.toFixed(n));return (rounded>0?'+':'')+number(rounded,n);};
export function freeze(rows,date,notes,currentDate,basis={}) {
  const duration=basis.duration||portfolioDurationEvidence(rows.map(r=>r.fund),rows.map(r=>r.weight),{cutoff:date,date:basis.durationDate});
  const durationById=new Map(duration.holdings.map(h=>[h.id,h.value]));
  const commonScore=basis.scoreDate||rows.flatMap(r=>(r.fund.scores||[]).map(s=>s.signal_date)).filter(d=>d<=date).sort().at(-1);
  const funds=rows.map(({fund:f,weight})=>{
    const s=(f.scores||[]).find(s=>s.signal_date===commonScore);
    const op=f.operations?.institution;
    const size=lastAt((f.detail_v3?.allocation||[]).filter(x=>x.net_asset>0),date,'info_date');
    const managers=(f.detail_v3?.managers||[]).filter(m=>m.start_date<=date&&(!m.end_date||m.end_date>date)).map(m=>m.name).sort().join('、');
    return {id:f.id,name:f.name,code:f.code,weight,R:s?.R??null,P:s?.P??null,Q:s?.Q_B??null,
      duration:durationById.get(f.id)??null,managers:managers||null,
      size:size?.net_asset??null,sizeDate:size?.datetime??null,
      status:op?.datetime<=date?[opLabel(op.subscribe_status),opLabel(op.redeem_status)].map(v=>v||'—').join(' / '):null,
      statusDate:op?.datetime<=date?op.datetime:null,window:date===currentDate?f.next_open:null,...(notes[f.id]?.entry<=date?notes[f.id]:{})};
  });
  const weighted=k=>funds.every(f=>Number.isFinite(f[k]))?funds.reduce((v,f)=>v+f.weight*f[k],0):null;
  return {date,scoreDate:commonScore,durationDate:duration.date,coverage:duration.coveredWeight,R:weighted('R'),P:weighted('P'),Q:weighted('Q'),duration:duration.value,funds};
}
function snapshots(name,keys,warn) {
  return keys.filter(k=>k.startsWith(scope(name)+'snapshot/')).map(k=>read(k,warn))
    .filter(s=>{
      const valid=s&&typeof s.id==='string'&&typeof s.saved==='string'&&dateKey(s.date)
        &&Array.isArray(s.funds)&&s.funds.length>0
        &&s.funds.every(f=>f&&typeof f.id==='string'&&Number.isFinite(f.weight)&&f.weight>=0)
        &&s.funds.some(f=>f.weight>0);
      if(!valid)warn();
      return valid;
    })
    .sort((a,b)=>a.date.localeCompare(b.date)||a.saved.localeCompare(b.saved)||a.id.localeCompare(b.id));
}
function effectiveDate(rows) {return rows.map(r=>observations(r.fund).at(-1)?.date).filter(Boolean).sort().at(-1);}
function changes(previous,current) {
  const before=new Map((previous?.funds||[]).map(f=>[f.id,f])),after=new Map(current.funds.map(f=>[f.id,f]));
  return [...new Set([...before.keys(),...after.keys()])].map(id=>{
    const a=before.get(id),b=after.get(id),delta=(b?.weight||0)-(a?.weight||0);
    return {id,name:(b||a).name,from:a?.weight||0,to:b?.weight||0,kind:!previous?'期初':!a?'调入':!b?'调出':Math.abs(delta)<1e-9?'持平':delta>0?'增持':'减持'};
  });
}
function notesKey(book,id){return scope(book)+'note/'+encodeURIComponent(id);}
function snapshotNotes(rows,book,warn){
  return Object.fromEntries(rows.map(({fund:f})=>{
    const note=read(notesKey(book,f.id),warn);
    if(note===null)return [f.id,{}];
    if(!dateKey(note?.entry)||typeof note.reason!=='string'||typeof note.note!=='string'){
      warn();
      return [f.id,{}];
    }
    return [f.id,{entry:note.entry,reason:note.reason,note:note.note}];
  }));
}
function eventRows(f,n,current,records,end) {
  if(!n.entry) return [];
  const start=n.entry, events=[];
  const add=(d,t,v)=>{if(d>=start&&d<=end)events.push([f.name,d,t,v]);};
  for(const m of f.detail_v3?.managers||[]){add(m.start_date,'经理上任',m.name);add(m.end_date,'经理离任',m.name);}
  const byPeriod=new Map();
  for(const a of [...(f.detail_v3?.asset_history||[]).map(s=>({period:s.period_end,pub:s.pub,size:s.net_asset})),...(f.detail_v3?.allocation||[]).map(s=>({period:s.datetime,pub:s.info_date,size:s.net_asset}))]){
    if(a.pub&&a.size>0&&a.pub<=end)byPeriod.set(a.period,a);
  }
  const periods=[...byPeriod.values()].sort((a,b)=>a.period.localeCompare(b.period));
  periods.slice(1).forEach((a,i)=>{const b=periods[i],v=a.size/b.size-1;if(a.pub>=b.pub&&Math.abs(v)>=.2)add(a.pub,'规模环比变化',a.period+' · '+pp(v).replace(' pp','%')+' 至 '+number(a.size/1e8)+' 亿元');});
  let previous=null;
  for(const fact of [...records,current]){
    if(!fact?.status||!fact.statusDate)continue;
    if(previous&&previous.status!==fact.status)add(fact.statusDate,'机构申购 / 赎回',previous.status+' → '+fact.status);
    previous=fact;
  }
  if(current.window&&current.window>=end) events.push([f.name,current.window,'下次开放日','定期开放窗口']);
  return events;
}
// Value the old and new baskets with the same score and duration observations.
export async function reweighting(previous,snap,load,calendar){
  if(!previous)return null;
  const ids=[...new Set([...previous.funds,...snap.funds].map(f=>f.id))];
  const funds=new Map(await Promise.all(ids.map(async id=>[id,await load(id)])));
  const rows=items=>items.map(i=>({fund:funds.get(i.id),weight:i.weight}));
  const old=rows(previous.funds),current=rows(snap.funds);
  const reference=observations(old[0].fund),first=reference.find(p=>p.date>=previous.date),last=reference.filter(p=>p.date<=snap.date).at(-1);
  if(!first||!last||last.date<first.date||dayDifference(previous.date,first.date)>7||dayDifference(last.date,snap.date)>7)return null;
  let prior=old;
  if(first.week!==last.week){
    const history=portfolioHistory(old,'1y',{weekCalendar:calendar,startWeek:first.week,endWeek:last.week});
    if(!history.fullWindow||history.end!==last.date||history.start!==first.date)return null;
    prior=rows(history.finalWeights);
  }else if(old.some(({fund})=>!observations(fund).some(r=>r.date===last.date&&r.week===last.week)))return null;
  const union=ids.map(id=>({fund:funds.get(id),weight:1/ids.length}));
  const basis=freeze(union,snap.date,{},null);
  const before=freeze(prior,snap.date,{},null,basis),after=freeze(current,snap.date,{},null,basis);
  return {scoreDate:basis.scoreDate,durationDate:basis.durationDate,weightDate:last.date,rows:['R','P','Q','duration'].map((k,i)=>[['综合评分 R','收益评分 P','风险评分 Q','高频久期（年）'][i],before[k],after[k],diff(after[k],before[k]),k==='duration'?basis.durationDate:basis.scoreDate])};
}
// Follow both allocations from a single executable weekly endpoint to the same end.
export async function adjustmentEffect(previous,snapshot,until,load,calendar,nextAdjustment=false) {
  const list=changes(previous,snapshot), funds=await Promise.all(list.map(c=>load(c.id)));
  const all=calendar?.weeks||calendar;
  const calendarWeeks=Array.isArray(all)?all:funds[0].nav.map(r=>r[0]);
  const commonDates=new Map(funds[0].nav.filter(p=>p[2]&&p[1]>0).map(p=>[p[0],p[2]]));
  const first=calendarWeeks.find(w=>commonDates.get(w)>=snapshot.date);
  const last=nextAdjustment?calendarWeeks.find(w=>commonDates.get(w)>=until):calendarWeeks.filter(w=>commonDates.get(w)<=until&&commonDates.get(w)>=snapshot.date).at(-1);
  if(first&&first===last&&dayDifference(snapshot.date,commonDates.get(first))<=7)return {zeroLength:true,message:'同一周净值端点，尚无独立持有期。',rows:[]};
  if(!first||!last||first>=last)return {message:'等待调整后两个共同周净值端点。',rows:[]};
  const options={weekCalendar:calendarWeeks,startWeek:first,endWeek:last};
  const byId=new Map(funds.map(f=>[f.id,f]));
  const calc=(items,range=options)=>portfolioHistory(items.map(item=>({fund:byId.get(item.id),weight:item.weight})),'1y',range);
  const after=calc(snapshot.funds);
  if(!after.fullWindow||dayDifference(snapshot.date,after.start)>7||Math.abs(dayDifference(after.end,until))>7)
    return {message:'区间内存在共同净值缺口。',rows:[]};
  let before=null;
  if(previous){
    const reference=observations(byId.get(previous.funds[0].id));
    const execution=reference.find(p=>p.date>=previous.date);
    let oldWeights=null;
    if(execution&&dayDifference(previous.date,execution.date)<=7){
      if(execution.week===first)oldWeights=previous.funds;
      else{
        const accrued=calc(previous.funds,{...options,startWeek:execution.week,endWeek:first});
        if(accrued.fullWindow&&accrued.end===after.start)oldWeights=accrued.finalWeights;
      }
    }
    if(oldWeights){
      const counterfactual=calc(oldWeights);
      if(counterfactual.fullWindow&&counterfactual.path.length===after.path.length&&counterfactual.path.every((r,i)=>r.date===after.path[i].date))before=counterfactual;
    }
  }
  return {start:after.start,end:after.end,path:after.path,after:after.rawMetrics.ret,before:before?.rawMetrics.ret,
    impact:diff(after.rawMetrics.ret,before?.rawMetrics.ret),benchmark:after.benchmarkMetrics.ret,mdd:after.rawMetrics.mdd,
    rows:list.map((c,i)=>{const h=sinceEntry(funds[i],after.start,after.end);return {...c,ret:h.start===after.start&&h.end===after.end?h.ret:null};})};
}
export function mountJournal(host,{rows,holdingsHost,load,calendar,name,toast,onName,onRestore}) {
  const end=effectiveDate(rows);
  if(!end){host.textContent='暂无跟踪净值。';return ()=>[];}
  let book=(name||'我的组合').trim(), selected=null, opened=null, editing=false, run=0, report=[];
  function draw() {
    let issue=false;
    const warn=()=>{issue=true;};
    const token=++run, keys=recordKeys(warn), saved=snapshots(book,keys,warn), notes=snapshotNotes(rows,book,warn);
    for(const {fund} of rows){
      let entry=null;
      for(const s of saved) if(s.date<=end) entry=s.funds.some(f=>f.id===fund.id)?entry||s.date:null;
      if(!notes[fund.id].entry&&entry)notes[fund.id].entry=entry;
    }
    const amounts=rows.map(r=>r.weight), holdings=rows.map(r=>r.fund);
    const duration=portfolioDurationEvidence(holdings,amounts,{cutoff:end});
    const now=freeze(rows,end,notes,end,{duration});
    const previousDuration=duration.dates[1]?portfolioDurationEvidence(holdings,amounts,{date:duration.dates[1],cutoff:end}):null;
    const history=scoreTracking(rows,'1y');
    const time=rows.map(({fund:f},i)=>{
      const n=notes[f.id], cf=now.funds[i], series=history.fundSeries.get(f.id),
        h=sinceEntry(f,n.entry,end), dur=latestDurations(f.detail_v3?.duration_history?.high_frequency,end);
      return {f,n,cf,series,h,dur};
    });
    const events=time.flatMap(t=>eventRows(t.f,t.n,t.cf,saved.filter(s=>s.date<=end).map(s=>s.funds.find(f=>f.id===t.f.id)),end)).sort((a,b)=>b[1].localeCompare(a[1]));
    const snap= saved.find(s=>s.id===selected)||saved.at(-1), idx=saved.indexOf(snap), previous=saved[idx-1];
    const labels=[...new Set([book,...keys.map(k=>decodeURIComponent(k.slice(prefix.length).split('/')[0]))])];
    host.innerHTML='<div class="snapshot-heading"><div><h3>历史持仓快照</h3><small>'+safe(book)+' · '+saved.length+' 期记录 · 保存在此浏览器</small></div><div class="snap-controls"><label>生效日 <input type="date" class="snap-date" aria-label="快照生效日" max="'+end+'" value="'+end+'"></label><button class="primary" data-save>保存当前持仓</button></div></div><details class="book-switch"><summary>切换跟踪组合</summary><div class="track-toolbar"><input class="track-book" aria-label="跟踪组合名称" list="track-books" value="'+safe(book)+'" maxlength="60"><datalist id="track-books">'+labels.map(s=>'<option value="'+safe(s)+'">').join('')+'</datalist><button data-book>打开记录</button></div></details><div data-snap-body></div>';
    if(issue)host.querySelector('.snapshot-heading').insertAdjacentHTML('afterend','<div class="snap-empty" role="status">部分本地跟踪记录无法读取，原记录已保留。</div>');
    host.querySelector('[data-book]').onclick=()=>{const value=host.querySelector('.track-book').value.trim();if(!value)return;book=value;onName?.(book);selected=null;opened=null;editing=false;draw();};
    host.querySelector('[data-save]').onclick=()=>{
      const date=host.querySelector('.snap-date').value;
      if(!date||date>end) return toast('请选择有效的生效日。');
      const frozen=freeze(rows,date,notes,end), prior=snapshots(book,recordKeys(warn),warn).filter(s=>s.date<=date).at(-1);
      // The first recorded holding also supplies its default start date on the next draw.
      const contents=funds=>JSON.stringify(funds.map(({entry=date,...rest})=>({...rest,entry})));
      if(prior?.date===date&&contents(prior.funds)===contents(frozen.funds))return toast('此日期的持仓和记录已保存。');
      const record={...frozen,id:crypto.randomUUID(),saved:new Date().toISOString()};
      try{localStorage.setItem(scope(book)+'snapshot/'+record.id,JSON.stringify(record));}catch{return toast('浏览器存储空间不足，快照保存失败。');}
      selected=record.id;onName?.(book);draw();toast('持仓快照已保存。');
    };
    const timeById=new Map(time.map(t=>[t.f.id,t]));
    function renderFollow(){
      holdingsHost.querySelector('.holding-follow-row')?.remove();
      for(const button of holdingsHost.querySelectorAll('[data-follow]')){
        const id=button.dataset.follow,t=timeById.get(id);
        if(!t)continue;
        const active=id===opened;
        button.setAttribute('aria-expanded',String(active));
        button.textContent=active?'收起跟踪':'持有跟踪';
        button.onclick=()=>{opened=active?null:id;editing=false;renderFollow();button.focus({preventScroll:true});};
        if(!active)continue;
        const row=button.closest('tr'), detail=row.parentNode.insertRow(row.sectionRowIndex+1);
        detail.className='holding-follow-row';
        const cell=detail.insertCell();cell.colSpan=row.cells.length;
        const {f,n,h,series,dur}=t,cur=dur.at(-1),prev=dur.at(-2),recent=events.filter(e=>e[0]===f.name);
        const tile=(label,value,caption)=>'<div class="follow-stat"><span>'+safe(label)+'</span><strong>'+safe(value)+'</strong><small>'+safe(caption)+'</small></div>';
        const scoreDelta=['R','P','Q'].map(k=>'<span>'+k+' <b>'+signed(scoreChange(series[k]))+'</b></span>').join('');
        const durationText=cur?number(cur.value,2)+' 年':'—';
        const period=h.start?h.start+' 至 '+h.end:'等待可比净值';
        const pnl=n.entry?'<div class="follow-stats">'+tile('关注以来收益',percent(h.ret),period)+tile('同期同类超额',percent(h.excess),'相对同类平均')+tile('期间最大回撤',percent(h.mdd),'按周净值')+'</div>':'';
        cell.innerHTML='<div class="follow-body"><div class="follow-head"><div><b>持有跟踪</b><small>'+safe(n.entry?'关注日 '+n.entry:'设置关注日期后可查看持有期间表现')+'</small></div><button data-note="'+safe(id)+'">'+(n.entry?'编辑关注记录':'设置关注日期')+'</button></div>'+pnl+
          '<div class="follow-facts"><div><small>评分较上期</small><div class="follow-scores">'+scoreDelta+'</div></div><div><small>高频久期 · '+safe(cur?.date)+'</small><b>'+durationText+'</b> <span>较上期 '+signed(diff(cur?.value,prev?.value),2)+' 年</span></div>'+
          (n.reason?'<div><small>关注原因</small>'+safe(n.reason)+'</div>':'')+(n.note?'<div><small>观察结论</small>'+safe(n.note)+'</div>':'')+'</div>'+
          (recent.length?'<details><summary>关注期间事项 · '+recent.length+' 条</summary>'+table(['日期','事项','变化'],recent.map(e=>e.slice(1)))+'</details>':'')+'<div class="note-editor"></div></div>';
        cell.querySelector('[data-note]').onclick=()=>{editing=true;renderFollow();holdingsHost.querySelector('.track-form input')?.focus();};
        if(!editing)continue;
        const editor=cell.querySelector('.note-editor');
        editor.innerHTML='<form class="track-form"><label>加入 / 关注日<input required type="date" max="'+end+'" value="'+safe(n.entry||end)+'"></label><label>关注原因<input maxlength="240" value="'+safe(n.reason||'')+'"></label><label>观察结论<input maxlength="500" value="'+safe(n.note||'')+'"></label><button class="primary">保存记录</button><button type="button" data-cancel>取消</button></form>';
        editor.querySelector('[data-cancel]').onclick=()=>{editing=false;renderFollow();};
        editor.querySelector('form').onsubmit=e=>{
          e.preventDefault();const [a,b,c]=editor.querySelectorAll('input');
          try{localStorage.setItem(notesKey(book,id),JSON.stringify({entry:a.value,reason:b.value.trim(),note:c.value.trim()}));}
          catch{return toast('关注记录保存失败。');}
          editing=false;draw();toast('关注记录已保存。');
        };
      }
    }
    renderFollow();
    report=[{title:'本期变化',head:['基金','加入日期','实际起点','净值日','R','R变化','P','P变化','Q','Q变化','以来收益','同类超额','最大回撤','久期（年）','较上期（年）','久期日','关注原因','观察结论'],rows:time.map(t=>[t.f.name,t.n.entry,t.h.start,t.h.end,t.cf.R,scoreChange(t.series.R),t.cf.P,scoreChange(t.series.P),t.cf.Q,scoreChange(t.series.Q),t.h.ret,t.h.excess,t.h.mdd,t.dur.at(-1)?.value,diff(t.dur.at(-1)?.value,t.dur.at(-2)?.value),t.dur.at(-1)?.date,t.n.reason,t.n.note]),formats:{10:'%',11:'%',12:'%'}},
      {title:'跟踪久期变化',head:['前次估计日','前次久期','本次估计日','本次久期','变化（年）','本次覆盖'],rows:[[previousDuration?.date,previousDuration?.value,duration.date,duration.value,diff(duration.value,previousDuration?.value),duration.coveredWeight]],formats:{5:'%'}},
      {title:'重要事项',head:['基金','日期','事项','变化'],rows:events}];
    const target=host.querySelector('[data-snap-body]');
    if(!snap){target.innerHTML='<p class="snap-empty">保存第一期持仓后，可在这里对比调入、调出和调仓后的表现。</p>';return;}
    selected=snap.id;
    const delta=changes(previous,snap);
    const sch=['基金','调整','前次目标权重','本次目标权重','随后区间收益'];
    const metrics=['R','P','Q','duration'];
    const metricsRows=metrics.map((k,i)=>[['综合分 R','收益分 P','风险分 Q','同日高频久期（年）'][i],previous?.[k],snap[k],diff(snap[k],previous?.[k])]);
    report.push({title:'历史快照',head:['生效日','本地保存时间','基金','代码','权重','评分日','R','P','Q','久期估计日','久期（年）','加入日期','关注原因','观察结论'],rows:saved.flatMap(s=>s.funds.map(f=>[s.date,s.saved,f.name,f.code,f.weight,s.scoreDate,f.R,f.P,f.Q,s.durationDate,f.duration,f.entry,f.reason,f.note])),formats:{4:'%'}},
      {title:'所选快照指标',head:['指标','前次快照','所选快照','变化'],rows:metricsRows});
    target.innerHTML='<label>持仓记录 <select>'+saved.map((s,i)=>'<option value="'+safe(s.id)+'" '+(s.id===snap.id?'selected':'')+'>'+s.date+' · 第 '+(i+1)+' 次 · '+s.funds.length+' 只</option>').join('')+'</select></label> <button type="button" data-restore-snapshot>载入此快照持仓</button><details><summary>快照记录值</summary>'+table(['指标','前次快照','所选快照','跨期变化'],metricsRows.map(([k,a,b,c])=>[k,number(a),number(b),signed(c,2)]))+'<small>评分日 '+safe(snap.scoreDate)+' · 久期日 '+safe(snap.durationDate)+' · 久期覆盖 '+percent(snap.coverage)+'</small></details><div data-weight-effect></div><div data-effect></div><div data-linked></div>';
    target.querySelector('[data-restore-snapshot]').onclick=()=>onRestore(snap.funds,book);
    target.querySelector('select').onchange=e=>{selected=e.target.value;draw();};
    const effect=target.querySelector('[data-effect]');
    const show=(result)=>{
      if(token!==run||!host.isConnected)return;
      const resultRows=delta.map(c=>[c.name,c.kind,c.from,c.to,result?.rows.find(r=>r.id===c.id)?.ret]);
      effect.innerHTML=table(sch,resultRows.map(([n,k,a,b,r])=>[n,k,percent(a),percent(b),percent(r)]))+
        '<p>'+safe(result?.message||(result?'调整后 '+percent(result.after)+(previous?' · 延续原持仓 '+percent(result.before)+' · 调整影响 '+pp(result.impact):'')+' · '+result.start+' 至 '+result.end:'正在读取共同净值…'))+'</p>';
      if(result){report.push({title:'本期调整',head:sch,rows:resultRows,formats:{2:'%',3:'%',4:'%'}},{title:'调整效果',head:['实际起点','实际终点','调整后收益','延续原持仓收益','收益差','同类基准','期间回撤','说明'],rows:[[result.start,result.end,result.after,result.before,result.impact,result.benchmark,result.mdd,result.message]],formats:{2:'%',3:'%',4:'%',5:'%',6:'%'}});}
    };
    show(null);
    const intervals=saved.filter((s,i)=>saved[i+1]?.date!==s.date);
    const cachedLoad=new Map();
    const get=id=>{if(!cachedLoad.has(id))cachedLoad.set(id,load(id));return cachedLoad.get(id);};
    const calc=(s,old,next)=>adjustmentEffect(old,s,next?.date||end,get,calendar,!!next).catch(()=>({message:'历史持仓净值读取失败。',rows:[]}));
    const following=saved[idx+1];
    const selectedResult=calc(snap,previous,following);
    const chain=async()=>{
      let growth=1, benchmark=1, peak=1, loss=0, start=null, last=null;
      const completed=[];
      for(let i=0;i<intervals.length;i++){
        if(token!==run)return;
        const s=intervals[i], next=intervals[i+1];
        if(s.date===end)continue;
        const data=s.id===snap.id&&next?.id===following?.id?(await selectedResult):await calc(s,null,next);
        if(data.zeroLength)continue;
        if(!data.path||last&&last!==data.start){completed.length=0;break;}
        start??=data.start;
        for(const point of data.path){const level=growth*point.value;peak=Math.max(peak,level);loss=Math.max(loss,1-level/peak);}
        growth*=1+data.after;benchmark*=1+data.benchmark;last=data.end;
        completed.push([s.date,data.start,data.end,data.after,data.benchmark,growth-1]);
      }
      if(token!==run||!host.isConnected)return;
      target.querySelector('[data-linked]').innerHTML=completed.length?'<h4>自首次持仓记录以来</h4>'+table(['共同区间','组合累计收益','同类超额','最大回撤'],[[start+' 至 '+last,percent(growth-1),percent(growth/benchmark-1),percent(loss)]])+table(['持仓生效日','净值起点','净值终点','组合收益','同类收益','累计收益'],completed.map(([d,a,b,r,c,total])=>[d,a,b,percent(r),percent(c),percent(total)]))+'<small>各期按快照目标权重持有，下一份快照的首个可比周净值起切换权重。</small>':'<p class="pa-note">快照区间的连续共同周净值齐备后显示累计表现。</p>';
      if(completed.length)report.push({title:'持仓快照分期绩效',head:['生效日','实际起点','实际终点','本期组合','本期同类基准','链式累计'],rows:completed,formats:{3:'%',4:'%',5:'%'}});
    };
    const weights=reweighting(previous,snap,get,calendar).then(value=>{
      if(token!==run||!host.isConnected||!previous)return;
      const box=target.querySelector('[data-weight-effect]');
      if(!value){box.textContent='调整前持仓缺少共同净值，暂无同日权重比较。';return;}
      const head=['指标','调整前','调整后','权重调整影响','观测日'];
      box.innerHTML='<h4>调仓当日的评分与久期</h4>'+table(head,value.rows.map(([k,a,b,d,date])=>[k,number(a),number(b),signed(d,2),date]))+'<small>调整前资金权重按 '+safe(value.weightDate)+' 的净值计算。</small>';
      report.push({title:'同日调仓影响',head,rows:value.rows});
    }).catch(()=>{if(token===run&&host.isConnected)target.querySelector('[data-weight-effect]').textContent='调仓日数据暂缺。';});
    pending=Promise.all([selectedResult.then(show),chain(),weights]);
  }
  let pending=Promise.resolve();
  draw();
  return async()=>{await pending;return report;};
}
