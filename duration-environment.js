import {resource,showFailure} from './resources.js';
import {mountTimeChart} from './time-navigator.js';
import {durationDefinitionsHTML} from './duration-definitions.js';
import {percentilePair,percentileTone,currentReading,changeBadge} from './numeric-display.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const finite=value=>value!==null&&value!==undefined&&Number.isFinite(+value);
const num=(value,digits=2)=>finite(value)?(+value).toFixed(digits):'—';
const pct=value=>finite(value)?num(value,1)+'%':'—';
const signed=value=>finite(value)?(+value>0?'+':'')+num(value,3):'—';
const SERIES={median:'#176ca7',cv:'#8d759f',cv5:'#c27b46',relative:'#257c8b',risk:'#b46c56',year1:'#1976b5',year3:'#b28243'};

function yieldVolatilityBp(row){return finite(row.yield_vol_blend)?row.yield_vol_blend*10000:null;}

function chart(host,rows,options){
 mountTimeChart(host,{dates:rows.map(r=>r.date),points:rows.map(r=>[r.date,r[options.fields[0].key]]),key:options.label+'|'+options.fields.map(f=>f.key).join(','),draw:(plot,start,end)=>drawDurationChart(plot,rows.filter(r=>r.date>=start&&r.date<=end),options)});
}
function drawDurationChart(host,rows,{fields,unit='',band=false,label='',zero=false}){
 const rightField=fields.find(field=>field.axis==='right');
 const width=Math.max(280,host.clientWidth),height=260,left=57,right=rightField?54:15,top=20,bottom=35,plotWidth=width-left-right,plotHeight=height-top-bottom;
 const leftFields=fields.filter(field=>field.axis!=='right');
 const values=rows.flatMap(row=>leftFields.map(field=>row[field.key]).concat(band?[row.p25,row.p75]:[])).filter(finite).map(Number);
 const rightValues=rightField?rows.map(row=>row[rightField.key]).filter(finite).map(Number):[];
 if(!values.length&&!rightValues.length){host.innerHTML='<div class="de-empty">当前区间数据不足</div>';return;}
 function makeScale(samples,includeZero,percent){
  if(!samples.length)return null;
  let low=Math.min(...samples),high=Math.max(...samples);
  if(includeZero){low=Math.min(0,low);high=Math.max(0,high);}
  const spread=high-low||Math.max(Math.abs(high)*.1,.01);
  low-=spread*.1;high+=spread*.12;
  if(!includeZero)low=Math.max(0,low);
  if(percent){low=0;high=100;}
  return {y:value=>top+(high-value)/(high-low)*plotHeight,ticks:Array.from({length:4},(_,i)=>low+(high-low)*i/3),spread:high-low};
 }
 const leftScale=makeScale(values,zero,unit==='%'),rightScale=makeScale(rightValues,false,false);
 const y=value=>leftScale.y(value);
 const first=Date.parse(rows[0].date),last=Date.parse(rows.at(-1).date),x=date=>left+(Date.parse(date)-first)/(last-first||1)*plotWidth;
 const path=field=>{
  const scale=field.axis==='right'?rightScale:leftScale;
  if(!scale)return '';
  let pen=false;
  return rows.map(row=>{
   const value=row[field.key];
   if(!finite(value)){pen=false;return '';}
   const point=`${pen?'L':'M'}${x(row.date).toFixed(2)},${scale.y(value).toFixed(2)}`;
   pen=true;return point;
  }).join(' ');
 };
 const fieldLabel=field=>rightField?field.name+(field.axis==='right'?'（右轴）':'（左轴）'):field.name;
 let area='';if(band){let runs=[],run=[];for(const row of rows){if(finite(row.p25)&&finite(row.p75))run.push(row);else{if(run.length)runs.push(run);run=[];}}if(run.length)runs.push(run);area=runs.filter(run=>run.length>1).map(run=>`<path d="M${run.map(row=>`${x(row.date)},${y(row.p75)}`).join(' L')} L${[...run].reverse().map(row=>`${x(row.date)},${y(row.p25)}`).join(' L')} Z" fill="#3f8fc0" fill-opacity=".13" class="de-quartile-band"/>`).join('');}
 const ticks=leftScale?.ticks||[];
 const rightTicks=rightScale?rightScale.ticks.map(tick=>`<text class="de-right-tick" x="${width-right+8}" y="${rightScale.y(tick)+4}" style="fill:${rightField.color}">${num(tick,rightScale.spread<.1?3:2)}</text>`).join(''):'';
 const dates=[rows[0].date,...(width>600?[rows[Math.floor(rows.length/2)].date]:[]),rows.at(-1).date].filter((date,i,array)=>array.indexOf(date)===i);
 host.innerHTML=`<div class="de-legend">${fields.map(field=>`<span><i style="background:${field.color}"></i>${esc(fieldLabel(field))}</span>`).join('')}${band?'<span><i class="de-band-key"></i>P25—P75</span>':''}<em>${esc(unit)}</em></div><div class="de-chart-canvas"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}" style="height:${height}px"><title>${esc(label)}</title>${ticks.map(tick=>`<line class="de-grid" x1="${left}" y1="${y(tick)}" x2="${width-right}" y2="${y(tick)}"/><text x="${left-8}" y="${y(tick)+4}" text-anchor="end">${num(tick,unit==='%'?0:zero?3:2)}</text>`).join('')}${zero&&unit!=='%'?`<line x1="${left}" x2="${width-right}" y1="${y(0)}" y2="${y(0)}" stroke="#9bafc3" stroke-dasharray="4 3"/>`:''}${rightTicks}${area}${fields.map(field=>`<path d="${path(field)}" fill="none" stroke="${field.color}" stroke-width="2" ${field.dashed?'stroke-dasharray="5 3"':''}/>`).join('')}${dates.map((date,i)=>`<text x="${x(date)}" y="${height-12}" text-anchor="${i===0?'start':i===dates.length-1?'end':'middle'}">${date}</text>`).join('')}<line class="de-cursor" y1="${top}" y2="${height-bottom}" hidden/><rect class="de-chart-hit" x="${left}" y="${top}" width="${plotWidth}" height="${plotHeight}" fill="transparent" tabindex="0" aria-label="左右方向键查看日期和指标"/></svg><div class="de-tooltip" hidden></div></div>`;
 const canvas=host.querySelector('.de-chart-canvas'),hit=canvas.querySelector('.de-chart-hit'),tip=canvas.querySelector('.de-tooltip'),cursor=canvas.querySelector('.de-cursor');let current=rows.length-1;
 function show(index){current=Math.max(0,Math.min(rows.length-1,index));const row=rows[current];cursor.removeAttribute('hidden');cursor.setAttribute('x1',x(row.date));cursor.setAttribute('x2',x(row.date));tip.innerHTML=`<b>${esc(row.date)}</b>${fields.map(field=>`<span>${esc(fieldLabel(field))}<strong>${num(row[field.key],3)}${unit==='%'?'%':''}</strong></span>`).join('')}${band?`<span>P25—P75<strong>${num(row.p25,3)}—${num(row.p75,3)}</strong></span>`:''}<small>同日有效 ${num(row.n,0)} 只</small>`;tip.hidden=false;
  const canvasBox=canvas.getBoundingClientRect(), cursorX=cursor.getBoundingClientRect().left-canvasBox.left;
  const inset=6, gap=12, tipWidth=tip.offsetWidth;
  const leftRoom=cursorX-inset-gap, rightRoom=canvasBox.width-cursorX-inset-gap;
  const below=Math.max(leftRoom,rightRoom)<tipWidth;
  tip.classList.toggle('de-tooltip-below',below);
  tip.style.left=below?'':(leftRoom>=rightRoom?inset:canvas.clientWidth-tipWidth-inset)+'px';
 }
 hit.onpointermove=event=>{const rect=hit.getBoundingClientRect(),target=first+(event.clientX-rect.left)/rect.width*(last-first);show(rows.reduce((best,row,i)=>Math.abs(Date.parse(row.date)-target)<Math.abs(Date.parse(rows[best].date)-target)?i:best,0));};
 const hide=()=>{tip.hidden=true;cursor.setAttribute('hidden','');};
 hit.onpointerleave=hide;hit.onblur=hide;hit.onkeydown=event=>{if(event.key==='Escape'){hide();return;}if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();show(current+(event.key==='ArrowRight'?1:-1));}};
}

export async function mountDurationEnvironment(host,ctx={}){
 host.innerHTML='<div class="panel de-empty" role="status">正在读取主界面同日久期统计…</div>';
 let payload,version,sequence=0;
 try{
  const snapshot=await resource('pro-data/duration/pure_all.json',{retain:true});
  payload=snapshot.data;version=snapshot.version;
 }catch(error){showFailure(host,error,()=>ctx.navigate('environment'));return {dispose(){}}}
 if(!host.isConnected)return {dispose(){}};
 async function changeScope(next){
   const ticket=++sequence;
   if(!Object.hasOwn(payload.scopes,next))return;
   const label=host.querySelector('[data-de-date-note]');
   const currentText=label.textContent;
   const group=payload.scopes[next];
   if(!group.series){
     host.setAttribute('aria-busy','true');
     label.textContent='正在加载'+group.label+'…';
     try{
       const response=await resource('pro-data/duration/'+next+'.json?v='+version,{retain:true});
       group.series=response.data;
     }catch(error){
       if(active&&ticket===sequence){label.textContent=currentText;ctx.toast(error.message)}return;
     }finally{if(ticket===sequence)host.removeAttribute('aria-busy')}
   }
   if(active&&ticket===sequence&&host.isConnected){
     scope=next;host.removeAttribute('aria-busy');render();
   }
 }
 let scope='pure_all',range='3y',observation='sufficient',durationMode='level',relativeMode='level',riskMode='level',active=true,frame;
 host.classList.add('duration-environment');

 host.innerHTML=`<section class="panel de-controls"><div class="de-control-row"><strong>基金范围</strong><div class="rangechips">${Object.entries(payload.scopes).map(([key,value])=>`<button data-de-scope="${key}" class="${key===scope?'active':''}">${esc(value.label)}</button>`).join('')}</div></div><div class="de-control-row"><strong>观察日期</strong><div class="rangechips"><button data-de-observation="sufficient" class="active">覆盖充分日</button><button data-de-observation="latest">最新观测日</button></div><span data-de-date-note></span></div><div class="de-control-row"><strong>历史区间</strong><div class="rangechips">${[['all','全部'],['2020','2020年以来'],['3y','近3年'],['1y','近1年'],['1m','近1月']].map(([key,label])=>`<button data-de-range="${key}" class="${key===range?'active':''}">${label}</button>`).join('')}</div></div></section><div data-de-summary></div><div class="metric-color-key"><span class="metric-tone-high"><i></i>P80及以上 · 高位</span><span class="metric-tone-upper"><i></i>P60—80 · 偏高</span><span class="metric-tone-middle"><i></i>P20—60 · 中位区间</span><span class="metric-tone-low"><i></i>P20及以下 · 低位</span><em>颜色表示历史位置</em></div><section class="de-charts"><article class="panel"><div class="de-card-head"><h3>绝对久期中位数</h3><div class="rangechips"><button data-de-duration="level" class="active">久期读数</button><button data-de-duration="percentile">分位走势</button></div></div><div data-de-readout="duration"></div><div data-de-chart="duration"></div></article><article class="panel"><div class="de-card-head"><h3>绩优基金与同类基金绝对久期中位数</h3><span>近252日收益前10% · 每日滚动</span></div><div data-de-readout="leaders"></div><div data-de-chart="leaders"></div><p class="de-caption" data-de-leaders></p></article><article class="panel"><div class="de-card-head"><h3>久期分歧度</h3><span>CV</span></div><div data-de-readout="cv"></div><div data-de-chart="cv"></div></article><article class="panel"><div class="de-card-head"><h3>久期分歧度5日平滑变化值</h3></div><div data-de-readout="cvchange"></div><div data-de-chart="cvchange"></div></article><article class="panel"><div class="de-card-head"><h3>相对久期</h3><div class="rangechips"><button data-de-relative="level" class="active">读数</button><button data-de-relative="percentile">分位走势</button></div></div><div data-de-readout="relative"></div><div data-de-chart="relative"></div></article><article class="panel"><div class="de-card-head"><h3>波动率调整后久期</h3><div class="rangechips"><button data-de-risk="level" class="active">读数</button><button data-de-risk="percentile">分位走势</button></div></div><div data-de-readout="risk"></div><div data-de-chart="risk"></div></article></section><section class="panel de-method">${durationDefinitionsHTML()}<div data-de-version></div></section>`;

 window.bondWorkspace?.mountEnvironment(host);
 const definitions={
  '绝对久期中位数':['久期中位数','同日有效基金久期的中位数，单位：年；阴影为P25—P75，灰线为中债新综合指数平均现金流法久期。'],
  '久期分歧度':['久期分歧 CV','同日久期样本标准差 ÷ 均值。越高表示基金之间的久期分歧越大。'],
  '绩优基金与同类基金绝对久期中位数':['绩优基金久期','同类为当前所选基金范围。按近252个交易日复权收益取前10%作为绩优组，分别展示绩优组与同类全体的久期中位数。'],
  '久期分歧度5日平滑变化值':['久期分歧度5日平滑变化值','每天取最近5个交易日久期分歧度的平均值，再与5个交易日前的平均值相减。正值表示分歧扩大，负值表示收窄。'],
  '相对久期':['相对久期','基金久期中位数 ÷ 同日中债新综合指数平均现金流法久期。单位：倍；大于1表示长于指数。'],
  '波动率调整后久期':['波动率调整后久期','基金久期中位数 × 10年国债利率日变动波动率（120日占40%、750日占60%）。波动率以bp计，结果单位：bp/日。'],
  '历史分位':['历史分位','近1/3年内不高于当前读数的历史观测占比。P80表示80%的历史读数不高于当前；历史不足留空。']
 };
 const scopeDescriptions={pure_all:'中长期纯债与短期纯债',long_all:'中长期纯债',short_all:'短期纯债',pure_rate:'中长期与短期纯债中的利率型基金',pure_credit:'中长期与短期纯债中的信用型基金',primary_all:'一级债基'};
 function helpText(key){return `范围：${scopeDescriptions[scope]}。${definitions[key][1]}`;}
 function help(key){const [title]=definitions[key],body=helpText(key);return `<details class="de-help" data-help-key="${esc(key)}"><summary aria-label="${esc(title)}定义" aria-description="${esc(body)}">ⓘ</summary><div class="de-help-body"><strong>${esc(title)}</strong><p>${esc(body)}</p></div></details>`;}

 const $=selector=>host.querySelector(selector);
 host.querySelectorAll('.de-card-head h3').forEach(h=>{const key=h.textContent;if(definitions[key])h.outerHTML=`<div class="de-title-help">${h.outerHTML}${help(key)}</div>`;});
 host.querySelector('.metric-color-key').insertAdjacentHTML('beforeend',help('历史分位'));
 host.addEventListener('click',event=>{if(!event.target.closest('.de-help'))host.querySelectorAll('.de-help[open]').forEach(d=>d.open=false);});
 host.addEventListener('keydown',event=>{if(event.key==='Escape')host.querySelectorAll('.de-help[open]').forEach(d=>d.open=false);});
 function state(){const data=payload.scopes[scope],current=observation==='latest'?data.latest:data.sufficiently_covered||data.latest;return {data,current};}
 function rows(){const {data,current}=state();let from='';const end=new Date(current.date+'T00:00:00Z');if(range==='2020')from='2020-01-01';else if(range==='3y'||range==='1y'){end.setUTCFullYear(end.getUTCFullYear()-+range[0]);from=end.toISOString().slice(0,10);}else if(range==='1m'){end.setUTCMonth(end.getUTCMonth()-1);from=end.toISOString().slice(0,10);}return data.series.filter(row=>(!from||row.date>=from)&&row.date<=current.date);}
 function drawCharts(){if(!active||!host.isConnected)return;const visible=rows();chart($('[data-de-chart="duration"]'),visible,{fields:durationMode==='level'?[{key:'median',name:'基金久期中位数',color:SERIES.median},{key:'index_duration',name:'中债新综合指数久期（现金流法）',color:'#8797ab',dashed:true}]:[{key:'duration_percentile_1y',name:'绝对久期近1年分位',color:SERIES.year1},{key:'duration_percentile_3y',name:'绝对久期近3年分位',color:SERIES.year3,dashed:true}],band:durationMode==='level',unit:durationMode==='level'?'年':'%',zero:durationMode!=='level',label:'同日产品绝对久期及完整历史分位'});chart($('[data-de-chart="cv"]'),visible,{fields:[{key:'cv',name:'CV',color:SERIES.cv}],label:'每日久期分歧'});chart($('[data-de-chart="leaders"]'),visible,{fields:[{key:'median',name:'同类基金',color:'#8797ab'},{key:'leader_median',name:'绩优基金',color:'#176ca7'}],unit:'年',label:'滚动绩优基金与同类基金绝对久期中位数'});chart($('[data-de-chart="cvchange"]'),visible,{fields:[{key:'cv_smoothed_change_5d',name:'久期分歧变化',color:SERIES.cv5}],zero:true,label:'久期分歧与5个交易日前的差值'});chart($('[data-de-chart="relative"]'),visible,{fields:relativeMode==='level'?[{key:'relative_duration',name:'相对新综合指数久期',color:SERIES.relative}]:[{key:'relative_percentile_1y',name:'近1年分位',color:SERIES.year1},{key:'relative_percentile_3y',name:'近3年分位',color:SERIES.year3,dashed:true}],unit:relativeMode==='level'?'倍':'%',zero:relativeMode!=='level',label:'相对久期及完整历史分位'});const riskRows=riskMode==='level'?visible.map(row=>({...row,yield_vol_bp:yieldVolatilityBp(row)})):visible;
  chart($('[data-de-chart="risk"]'),riskRows,{fields:riskMode==='level'?[{key:'vol_adjusted_exposure_bp',name:'波动率调整后久期',color:SERIES.risk},{key:'yield_vol_bp',name:'10年国债收益率合成波动率',axis:'right',color:'#267793',dashed:true}]:[{key:'exposure_percentile_1y',name:'近1年分位',color:SERIES.year1},{key:'exposure_percentile_3y',name:'近3年分位',color:SERIES.year3,dashed:true}],unit:riskMode==='level'?'bp/日':'%',zero:riskMode!=='level',label:'波动率调整后久期及完整历史分位'});}
 function render(){const {data,current}=state();$('[data-de-date-note]').textContent=`${current.date} · 有效基金 ${current.n.toLocaleString()} 只`;
  const card=(title,value,sub,one=null,three=null,ranked=false)=>`<article class="panel de-stat"><div class="de-stat-title">${title}${help(({'久期中位数':'绝对久期中位数','久期分歧 CV':'久期分歧度'})[title]||title)}</div><strong class="metric-tone-${ranked?percentileTone(finite(three)?three:one):'middle'}">${value}</strong><small>${sub}</small>${ranked?percentilePair(one,three):''}</article>`;
  $('[data-de-summary]').innerHTML=`<div class="de-summary-head"><strong>${esc(data.label)} · ${esc(current.date)}</strong><span>同日有效 <b>${current.n}</b> / 当前目录 ${data.catalog_count} 只 · 已剔除 ${data.excluded_amortized} 只已知摊余成本产品</span></div><div class="de-stat-grid">${card('久期中位数',num(current.median,3)+'<em>年</em>',`P25—P75：${num(current.p25,3)}—${num(current.p75,3)} 年`,current.duration_percentile_1y,current.duration_percentile_3y,true)}${card('久期分歧 CV',num(current.cv,3),`平滑后5日变化 ${changeBadge(current.cv_smoothed_change_5d)}`)}${card('相对久期',num(current.relative_duration,3)+'<em>倍</em>','相对市场指数久期',current.relative_percentile_1y,current.relative_percentile_3y,true)}${card('波动率调整后久期',num(current.vol_adjusted_exposure_bp,3)+'<em>bp/日</em>','久期 × 利率波动率',current.exposure_percentile_1y,current.exposure_percentile_3y,true)}</div>`;
  host.querySelectorAll('[data-help-key]').forEach(d=>{const body=helpText(d.dataset.helpKey),summary=d.querySelector('summary');summary.setAttribute('aria-description',body);d.querySelector('.de-help-body p').textContent=body;d.onpointerenter=e=>{if(e.pointerType!=='touch')d.open=true;};d.onpointerleave=()=>{d.open=false;};d.onfocusin=()=>{d.open=true;};d.onfocusout=e=>{if(!d.contains(e.relatedTarget))d.open=false;};summary.onclick=e=>{e.preventDefault();host.querySelectorAll('.de-help[open]').forEach(other=>{if(other!==d)other.open=false;});d.open=true;};});
  $('[data-de-readout="duration"]').innerHTML=currentReading(current.median,'年',current.date,{ranked:true,one:current.duration_percentile_1y,three:current.duration_percentile_3y,extra:'市场指数 '+num(current.index_duration,3)+' 年'});
  $('[data-de-readout="relative"]').innerHTML=currentReading(current.relative_duration,'倍',current.date,{ranked:true,one:current.relative_percentile_1y,three:current.relative_percentile_3y});
  $('[data-de-readout="risk"]').innerHTML=currentReading(current.vol_adjusted_exposure_bp,'bp/日',current.date,{ranked:true,one:current.exposure_percentile_1y,three:current.exposure_percentile_3y});
  $('[data-de-readout="cv"]').innerHTML=currentReading(current.cv,'',current.date,{extra:'平滑后5日变化 '+changeBadge(current.cv_smoothed_change_5d)});
  $('[data-de-readout="leaders"]').innerHTML=currentReading(current.leader_median,'年',current.date,{extra:'同类 '+num(current.median,3)+' 年 · 差值 '+changeBadge(current.leader_minus_all,'年')});
  $('[data-de-readout="cvchange"]').innerHTML=currentReading(current.cv_smoothed_change_5d,'',current.date,{digits:4,extra:current.cv_smoothed_change_5d==null?'数据不足':current.cv_smoothed_change_5d>0?'↑ 分歧扩大':current.cv_smoothed_change_5d<0?'↓ 分歧收窄':'分歧持平'});
  $('[data-de-leaders]').textContent=`${current.date} · 参与收益排名 ${current.leader_rank_n}只；绩优组 ${current.leader_selected_n}只，同日久期有效 ${current.leader_duration_n}只；久期差 ${signed(current.leader_minus_all)}年。`;
  const index=payload.source_versions.index_duration,comparison=payload.version_reconciliation.find(row=>row.scope===scope);
  $('[data-de-version]').innerHTML=`<p class="de-caption">久期观测截至 ${esc(payload.metadata.observation_cutoff)}；基准指数截至 ${esc(index.last)}。</p>`;
  host.querySelectorAll('[data-de-scope]').forEach(button=>{button.classList.toggle('active',button.dataset.deScope===scope);button.setAttribute('aria-pressed',String(button.dataset.deScope===scope));});host.querySelectorAll('[data-de-range]').forEach(button=>button.classList.toggle('active',button.dataset.deRange===range));host.querySelectorAll('[data-de-observation]').forEach(button=>button.classList.toggle('active',button.dataset.deObservation===observation));drawCharts();
 }
 host.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.deScope){changeScope(button.dataset.deScope);}else if(button.dataset.deRange){range=button.dataset.deRange;render();}else if(button.dataset.deObservation){observation=button.dataset.deObservation;render();}else if(button.dataset.deDuration){durationMode=button.dataset.deDuration;host.querySelectorAll('[data-de-duration]').forEach(b=>b.classList.toggle('active',b===button));drawCharts();}else if(button.dataset.deRelative){relativeMode=button.dataset.deRelative;host.querySelectorAll('[data-de-relative]').forEach(b=>b.classList.toggle('active',b===button));drawCharts();}else if(button.dataset.deRisk){riskMode=button.dataset.deRisk;host.querySelectorAll('[data-de-risk]').forEach(b=>b.classList.toggle('active',b===button));drawCharts();}});
 render();
 let width=host.clientWidth;const observer=new ResizeObserver(()=>{if(!host.isConnected){observer.disconnect();return;}if(width===host.clientWidth)return;width=host.clientWidth;cancelAnimationFrame(frame);frame=requestAnimationFrame(drawCharts);});observer.observe(host);
 return {dispose(){active=false;observer.disconnect();cancelAnimationFrame(frame);},refresh:render};
}
