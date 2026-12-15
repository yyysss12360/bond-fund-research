const states=new WeakMap();
const finite=x=>x!=null&&Number.isFinite(+x);
export function redrawTimeChart(host){
 const s=states.get(host);
 if(s)s.draw(s.plot,s.dates[s.lo],s.dates[s.hi]);
}
export function selectedChartRange(host){
 const chart=host?.matches('.time-chart')?host:host?.querySelector('.time-chart');
 const state=states.get(chart);
 if(!state || (state.lo===0 && state.hi===state.dates.length-1))return null;
 return [state.dates[state.lo],state.dates[state.hi]];
}
export function mountTimeChart(host,{dates,points=[],key='',draw}){
 dates=[...new Set(dates)].filter(d=>Number.isFinite(Date.parse(d))).sort();
 if(dates.length<2){
  states.delete(host);host.classList.remove('time-chart');host.replaceChildren();
  draw(host,dates[0],dates.at(-1));return;
 }
 const identity=key+'|'+dates[0]+'|'+dates.at(-1)+'|'+dates.length;
 let s=states.get(host);
 if(!s||s.identity!==identity||!host.contains(s.plot)){
  host.innerHTML='<div class="time-chart-plot"></div><div class="time-navigator"><div class="time-nav-track"><svg viewBox="0 0 1000 36" preserveAspectRatio="none" aria-hidden="true"></svg><div class="time-nav-window" title="拖动平移时间区间"></div><input type="range" min="0" step="1" aria-label="时间滑块开始"><input type="range" min="0" step="1" aria-label="时间滑块结束"></div></div>';
  s={identity,lo:0,hi:dates.length-1,plot:host.querySelector('.time-chart-plot')};states.set(host,s);
 }
 s.draw=draw;s.dates=dates;
 const inputs=host.querySelectorAll('.time-nav-track input'),windowEl=host.querySelector('.time-nav-window'),track=host.querySelector('.time-nav-track'),svg=track.querySelector('svg');
 const good=points.filter(p=>finite(p[1])),values=good.map(p=>+p[1]),min=Math.min(...values),max=Math.max(...values),lookup=new Map(dates.map((d,i)=>[d,i]));
 let pen=false;const path=points.map(([d,v])=>{if(!finite(v)||!lookup.has(d)){pen=false;return '';}const part=`${pen?'L':'M'}${lookup.get(d)/(dates.length-1)*1000},${32-(v-min)/(max-min||1)*27}`;pen=true;return part;}).join(' ');
 svg.innerHTML=`<path d="${path}" fill="none" stroke="#8aa9cb" stroke-width="1.3"/>`;
 function update(lo,hi){s.lo=Math.max(0,Math.min(dates.length-2,lo));s.hi=Math.max(s.lo+1,Math.min(dates.length-1,hi));inputs.forEach((el,i)=>{el.max=dates.length-1;el.value=i?s.hi:s.lo;el.setAttribute('aria-valuetext',dates[i?s.hi:s.lo]);});windowEl.style.left=s.lo/(dates.length-1)*100+'%';windowEl.style.width=(s.hi-s.lo)/(dates.length-1)*100+'%';s.plot.classList.toggle('can-pan',s.hi-s.lo<dates.length-1);s.draw(s.plot,dates[s.lo],dates[s.hi]);host.dispatchEvent(new CustomEvent('chart-range-change',{bubbles:true,detail:[dates[s.lo],dates[s.hi]]}));}
 inputs[0].oninput=e=>update(Math.min(+e.target.value,s.hi-1),s.hi);inputs[1].oninput=e=>update(s.lo,Math.max(s.lo+1,+e.target.value));
 let drag=null;windowEl.onpointerdown=e=>{drag={x:e.clientX,lo:s.lo,hi:s.hi};windowEl.setPointerCapture(e.pointerId);e.preventDefault();};windowEl.onpointermove=e=>{if(!drag)return;const step=Math.round((e.clientX-drag.x)/track.clientWidth*(dates.length-1)),shift=Math.max(-drag.lo,Math.min(dates.length-1-drag.hi,step));update(drag.lo+shift,drag.hi+shift);};windowEl.onpointerup=windowEl.onpointercancel=()=>drag=null;
 const times=dates.map(Date.parse);
 function nearest(time){
  let low=0,high=times.length-1;
  while(low<high){const mid=Math.floor((low+high)/2);if(times[mid]<time)low=mid+1;else high=mid;}
  return low && time-times[low-1]<times[low]-time ? low-1 : low;
 }
 function plotBounds(event){
  const svg=event.target.closest?.('svg');
  const axis=svg?.querySelector('.de-grid,.v3-grid,.rd-gridline');
  const box=axis?.getBoundingClientRect();
  return box?.width && event.clientX>=box.left && event.clientX<=box.right ? box : null;
 }
 let pan=null;
 s.plot.onpointerdown=e=>{
  if(e.pointerType!=='mouse'||e.button!==0||s.hi-s.lo===dates.length-1)return;
  const box=plotBounds(e);
  if(!box)return;
  pan={id:e.pointerId,x:e.clientX,width:box.width,lo:s.lo,hi:s.hi};
  s.plot.setPointerCapture(e.pointerId);
 };
 s.plot.onpointermove=e=>{
  if(!pan||e.pointerId!==pan.id)return;
  const dx=e.clientX-pan.x;
  if(!s.plot.classList.contains('is-panning')&&Math.abs(dx)<3)return;
  s.plot.classList.add('is-panning');
  const span=times[pan.hi]-times[pan.lo],count=pan.hi-pan.lo;
  const lo=Math.min(nearest(times[pan.lo]-dx/pan.width*span),dates.length-1-count);
  if(lo!==s.lo)update(lo,lo+count);
 };
 s.plot.onpointerup=s.plot.onpointercancel=s.plot.onlostpointercapture=e=>{
  if(pan?.id!==e.pointerId)return;
  pan=null;s.plot.classList.remove('is-panning');
  if(s.plot.hasPointerCapture(e.pointerId))s.plot.releasePointerCapture(e.pointerId);
 };
 s.plot.onwheel=e=>{
  const box=plotBounds(e);
  if(!box||!e.deltaY||pan)return;
  e.preventDefault();
  const pos=(e.clientX-box.left)/box.width;
  const span=times[s.hi]-times[s.lo],anchor=times[s.lo]+pos*span;
  const factor=Math.exp(Math.sign(e.deltaY)*Math.min(.48,Math.max(.08,Math.abs(e.deltaY)*(e.deltaMode===0?.002:.06))));
  const range=Math.min(times.at(-1)-times[0],span*factor);
  const start=Math.max(times[0],Math.min(times.at(-1)-range,anchor-pos*range));
  let lo=nearest(start),hi=nearest(start+range);
  // Short or irregular windows still move one observation per wheel step.
  if(lo===s.lo&&hi===s.hi){
   if(factor<1&&hi-lo>1){if(pos<.5)hi--;else lo++;}
   if(factor>1){if((pos<.5&&hi<times.length-1)||lo===0)hi=Math.min(hi+1,times.length-1);else lo--;}
  }
  if(hi<=lo){if(pos>.5&&lo>0)lo--;else hi=Math.min(lo+1,times.length-1);}
  if(lo!==s.lo||hi!==s.hi)update(lo,hi);
 };
 host.classList.add('time-chart');update(s.lo,s.hi);
}
