const valid=x=>typeof x==='number'&&Number.isFinite(x);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const scoreKinds={R:{label:'综合分 R',color:'#8765b2',field:'R'},P:{label:'收益分 P',color:'#d47743',field:'P'},Q:{label:'风险分 Q',color:'#229582',field:'Q_B'}};
export function scoreTracking(rows,window='1y'){
 const maps=rows.map(({fund})=>new Map((fund.scores||[]).filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s.signal_date)).map(s=>[s.signal_date,s])));
 let dates=[...new Set(maps.flatMap(m=>[...m.keys()]))].sort();
 const latest=dates.at(-1);if(latest&&window!=='all'){const d=new Date(latest+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-(window==='3m'?3:12));dates=dates.filter(x=>x>=d.toISOString().slice(0,10));}
 const total=rows.reduce((s,r)=>s+r.weight,0),series={},coverage={},fundSeries=new Map();
 for(const [key,kind] of Object.entries(scoreKinds)){
  coverage[key]=[];series[key]=dates.map(date=>{let amount=0,weight=0;rows.forEach((r,i)=>{const value=maps[i].get(date)?.[kind.field];if(valid(value)){amount+=r.weight*value;weight+=r.weight;}});coverage[key].push([date,total?weight/total:0]);return [date,total>0&&Math.abs(weight-total)<1e-9?amount/total:null];});
 }
 rows.forEach((r,i)=>fundSeries.set(r.fund.id,Object.fromEntries(Object.entries(scoreKinds).map(([k,s])=>[k,dates.map(date=>[date,maps[i].get(date)?.[s.field]??null])]))));
 return {dates,series,coverage,fundSeries};
}
export function scoreChange(points){const a=points.at(-1)?.[1],b=points.at(-2)?.[1];return valid(a)&&valid(b)?a-b:null;}
export function changeMarkup(value){const shown=valid(value)?Math.round(value*10)/10:null;return valid(shown)?`<span class="pa-score-delta ${shown>0?'up':shown<0?'down':'flat'}">${shown>0?'+':''}${shown.toFixed(1)}<small>较上期</small></span>`:'<span class="pa-score-delta flat">—<small>较上期</small></span>';}
export function scoreSpark(points,key='R'){
 const validPoints=points.filter(p=>valid(p[1]));if(!validPoints.length)return '<span class="pa-score-nohistory">暂无评分历史</span>';
 const first=Date.parse(points[0][0]),last=Date.parse(points.at(-1)[0]),x=d=>5+(Date.parse(d)-first)/(last-first||1)*134,y=v=>39-v/100*34;
 let pen=false;const d=points.map(p=>{if(!valid(p[1])){pen=false;return '';}const part=`${pen?'L':'M'}${x(p[0]).toFixed(2)},${y(p[1]).toFixed(2)}`;pen=true;return part;}).join(' ');
 return `<div class="pa-score-spark"><svg viewBox="0 0 144 44" role="img" aria-label="${esc(scoreKinds[key].label+'历史走势')}"><path d="M5 22H139" stroke="#e4eaf0" stroke-dasharray="3 3"/><path d="${d}" fill="none" stroke="${scoreKinds[key].color}" stroke-width="2"/>${validPoints.map(p=>`<circle cx="${x(p[0])}" cy="${y(p[1])}" r="2.5" fill="${scoreKinds[key].color}"><title>${p[0]} · ${p[1].toFixed(1)}</title></circle>`).join('')}</svg>${changeMarkup(scoreChange(points))}</div>`;
}
export function scoreTrendChart(history){
 if(!history.dates.length)return '<p>暂无评分历史</p>';
 const start=Date.parse(history.dates[0]),end=Date.parse(history.dates.at(-1));
 const draw=(width,height,cls)=>{
  const left=32,right=width-12,top=14,bottom=height-30,x=d=>left+(Date.parse(d)-start)/(end-start||1)*(right-left),y=v=>bottom-v/100*(bottom-top);
  return `<svg class="${cls}" viewBox="0 0 ${width} ${height}" data-x-start="${left}" data-x-end="${right}" role="img" aria-label="当前持仓加权评分历史，0至100分">${[0,20,40,60,80,100].map(v=>`<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#e7edf4"/><text x="${left-7}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}${Object.entries(scoreKinds).map(([key,s])=>{let pen=false;const d=history.series[key].map(p=>{if(!valid(p[1])){pen=false;return '';}const bit=`${pen?'L':'M'}${x(p[0])},${y(p[1])}`;pen=true;return bit;}).join(' ');return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.3"/>${history.series[key].filter(p=>valid(p[1])).map(p=>`<circle cx="${x(p[0])}" cy="${y(p[1])}" r="2.6" fill="${s.color}"/>`).join('')}`;}).join('')}<text x="${left}" y="${height-7}">${history.dates[0]}</text><text x="${right}" y="${height-7}" text-anchor="end">${history.dates.at(-1)}</text><line class="pa-tracking-crosshair" y1="${top}" y2="${bottom}" stroke="#8193a5" stroke-dasharray="3 3" visibility="hidden"/><rect class="pa-tracking-hit" x="${left}" y="${top}" width="${right-left}" height="${bottom-top}" fill="transparent" tabindex="0" role="slider" aria-label="查看评分日期" aria-valuemin="0" aria-valuemax="${history.dates.length-1}" aria-valuenow="${history.dates.length-1}"/></svg>`;
 };
 return `<div class="pa-tracking-plot" data-score-points="${esc(JSON.stringify(history.series))}"><div class="pa-tracking-legend">${Object.values(scoreKinds).map(s=>`<span style="--tracking-color:${s.color}">${s.label}</span>`).join('')}<small>分</small></div>${draw(900,250,'pa-tracking-wide')}${draw(340,224,'pa-tracking-narrow')}<div class="pa-tracking-readout" aria-live="polite"></div></div>`;
}
export function bindScoreTracking(root){
 root.querySelectorAll('.pa-tracking-plot').forEach(plot=>{const series=JSON.parse(plot.dataset.scorePoints),dates=series.R.map(p=>p[0]),start=Date.parse(dates[0]),end=Date.parse(dates.at(-1));let index=dates.length-1;
  const readout=plot.querySelector('.pa-tracking-readout');
  const show=i=>{index=Math.max(0,Math.min(dates.length-1,i));readout.textContent=dates[index]+'　'+Object.entries(scoreKinds).map(([k,s])=>s.label+' '+(valid(series[k][index][1])?series[k][index][1].toFixed(1):'—')).join('　');plot.querySelectorAll('svg').forEach(svg=>{const a=+svg.dataset.xStart,b=+svg.dataset.xEnd,x=a+(Date.parse(dates[index])-start)/(end-start||1)*(b-a),line=svg.querySelector('.pa-tracking-crosshair');line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('visibility','visible');svg.querySelector('.pa-tracking-hit').setAttribute('aria-valuenow',index);svg.querySelector('.pa-tracking-hit').setAttribute('aria-valuetext',readout.textContent);});};
  plot.querySelectorAll('svg').forEach(svg=>{const hit=svg.querySelector('.pa-tracking-hit');const move=e=>{const rect=svg.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*svg.viewBox.baseVal.width,a=+svg.dataset.xStart,b=+svg.dataset.xEnd,t=start+(x-a)/(b-a)*(end-start);let best=0;for(let i=1;i<dates.length;i++)if(Math.abs(Date.parse(dates[i])-t)<Math.abs(Date.parse(dates[best])-t))best=i;show(best);};hit.onpointermove=move;hit.onpointerdown=move;hit.onfocus=()=>show(index);hit.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();show(e.key==='Home'?0:e.key==='End'?dates.length-1:index+(e.key==='ArrowRight'?1:-1));}};});
 });
}
