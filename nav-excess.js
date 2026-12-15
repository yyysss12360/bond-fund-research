const finite=value=>value!==null&&value!==undefined&&Number.isFinite(+value);
const positive=value=>finite(value)&&+value>0;
const pct=value=>(value*100).toFixed(2)+'%';

/** Exact-date relative wealth; explicit missing observations remain gaps. */
export function relativeExcessPoints(fundPoints,benchmarkPoints,{dates,start,end}={}){
 const fund=new Map(fundPoints||[]),benchmark=new Map(benchmarkPoints||[]);
 const calendar=[...new Set(dates||[...fund.keys(),...benchmark.keys()])].filter(date=>(!start||date>=start)&&(!end||date<=end)).sort();
 const base=start||calendar.find(date=>positive(fund.get(date))&&positive(benchmark.get(date)));
 if(!base||!positive(fund.get(base))||!positive(benchmark.get(base)))return calendar.map(date=>[date,null]);
 const ratio=+benchmark.get(base)/+fund.get(base);
 return calendar.map(date=>[date,date>=base&&positive(fund.get(date))&&positive(benchmark.get(date))?+fund.get(date)/+benchmark.get(date)*ratio-1:null]);
}

/** SVG overlay for a separate right-hand excess axis. Put before NAV lines. */
export function excessSvg(points,{x,top=43,bottom=228,left=70,right=916,tickCount=3}={}){
 const values=(points||[]).filter(p=>finite(p[1])&&Number.isFinite(x(p[0]))).map(p=>+p[1]);
 if(!values.length)return {markup:'',domain:[0,0],y:()=>bottom};
 let lo=Math.min(0,...values),hi=Math.max(0,...values);
 if(hi-lo<.0001){lo=Math.min(lo,-.00005);hi=Math.max(hi,.00005);}
 const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
 const y=value=>bottom-(value-lo)/(hi-lo)*(bottom-top),zero=y(0),segments=[];let segment=[];
 const flush=()=>{if(segment.length)segments.push(segment);segment=[];};
 for(const point of points){if(!finite(point[1])||!Number.isFinite(x(point[0]))){flush();continue;}segment.push(point);}flush();
 const outline=segments.map(run=>run.map((p,i)=>`${i?'L':'M'}${x(p[0]).toFixed(2)},${y(p[1]).toFixed(2)}`).join(' ')).join(' ');
 const areas=segments.filter(run=>run.length>1).map(run=>`M${x(run[0][0]).toFixed(2)},${zero.toFixed(2)} ${run.map(p=>`L${x(p[0]).toFixed(2)},${y(p[1]).toFixed(2)}`).join(' ')} L${x(run.at(-1)[0]).toFixed(2)},${zero.toFixed(2)} Z`).join(' ');
 const ticks=[...new Set([lo,0,hi])].sort((a,b)=>a-b);
 return {domain:[lo,hi],y,markup:`<g class="nav-excess-overlay"><path class="nav-excess-area" d="${areas}" fill="#8a929a" fill-opacity=".20" stroke="none"/><line class="nav-excess-zero" x1="${left}" x2="${right}" y1="${zero}" y2="${zero}" stroke="#8a929a" stroke-opacity=".8" stroke-dasharray="4 4"/><path class="nav-excess-outline" d="${outline}" fill="none" stroke="#858e97" stroke-width="1.2" stroke-opacity=".85"/>${ticks.map(value=>`<line x1="${right}" x2="${right+4}" y1="${y(value)}" y2="${y(value)}" stroke="#8a929a"/><text class="nav-excess-axis" x="${right+8}" y="${y(value)+4}" fill="#69737e" font-size="12" font-family="inherit">${pct(value)}</text>`).join('')}</g>`};
}

export const EXCESS_METHOD='相对同类累计超额＝基金区间归一净值÷同类区间归一净值－1；灰色面积以右轴零线为界，正值跑赢、负值落后。';
