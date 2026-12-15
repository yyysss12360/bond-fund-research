const valid = Number.isFinite;
const dayMs = 86400000;
export const isoDay = time => new Date(time).toISOString().slice(0, 10);
const days = (a,b) => (Date.parse(b)-Date.parse(a))/dayMs;
function shiftMonths(date, count) {
  const d = new Date(date), wanted = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth()+count);
  const last = new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(wanted,last));
  return isoDay(d);
}
export function quantile(values, q) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a,b)=>a-b), x=(sorted.length-1)*q, lo=Math.floor(x);
  return sorted[lo]+(sorted[Math.ceil(x)]-sorted[lo])*(x-lo);
}
const cached = new WeakMap();
export function observations(fund) {
  if (cached.has(fund)) return cached.get(fund);
  const bench = new Map((fund.comparison?.points||[]).map(p=>[p[0],p]));
  const byDate = new Map();
  (fund.nav||[]).forEach((p,index)=>{
    if (!p[2] || !(p[1]>0)) return;
    const c=bench.get(p[0]);
    byDate.set(p[2],{date:p[2],week:p[0],nav:p[1],comparison:c?.[1],peer:c?.[fund.type==='一级债基'?3:2],index});
  });
  const rows=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
  cached.set(fund,rows);
  return rows;
}
function drawdown(rows, first, last) {
  let peak=rows[first].nav, target=peak, trough=first, loss=0;
  for (let i=first+1;i<=last;i++) {
    if (rows[i].index!==rows[i-1].index+1 || days(rows[i-1].date,rows[i].date)>21) return {loss:null,repair:null};
    peak=Math.max(peak,rows[i].nav);
    const decline=1-rows[i].nav/peak;
    if (decline>loss) {loss=decline; target=peak; trough=i;}
  }
  if (loss>0) for(let i=trough+1;i<=last;i++) {
    if(rows[i].nav>=target) return {loss,repair:days(rows[trough].date,rows[i].date)};
  }
  return {loss,repair:null};
}
function relative(a,b) {
  if (!(a.peer>0&&b.peer>0&&a.comparison>0&&b.comparison>0)) return null;
  const growth=b.nav/a.nav;
  if (Math.abs(b.comparison/a.comparison-growth)>2e-6) return null;
  return growth/(b.peer/a.peer)-1;
}
export function sinceEntry(fund, date, end) {
  if(!date) return {};
  const rows=observations(fund), i=rows.findIndex(r=>r.date>=date);
  let j=rows.length-1;
  while(j>=0 && end && rows[j].date>end) j--;
  if(i<0||j<i||days(date,rows[i].date)>7) return {};
  const a=rows[i], b=rows[j];
  return {start:a.date,end:b.date,ret:b.nav/a.nav-1,excess:relative(a,b),mdd:drawdown(rows,i,j).loss};
}
const experienceCache=new WeakMap();
export function holdingExperience(fund) {
  if(experienceCache.has(fund)) return experienceCache.get(fund);
  const rows=observations(fund), end=rows.at(-1)?.date, cutoff=end&&shiftMonths(end,-36);
  const result=[3,6,12].map(months=>{
    const returns=[], excess=[], losses=[], repairs=[];
    let unrecovered=0, j=0;
    for(let i=0;i<rows.length;i++) {
      const a=rows[i];
      if(a.date<cutoff) continue;
      const due=shiftMonths(a.date,months);
      j=Math.max(i+1,j);
      while(j<rows.length && rows[j].date<due) j++;
      if(j===rows.length) break;
      const b=rows[j];
      if(days(due,b.date)>7) continue;
      returns.push(b.nav/a.nav-1);
      const ex=relative(a,b);
      if(valid(ex)) excess.push(ex);
      const dd=drawdown(rows,i,j);
      if(valid(dd.loss)) losses.push(dd.loss);
      if(valid(dd.repair)) repairs.push(dd.repair);
      else if(dd.loss>0) unrecovered++;
    }
    const wins=returns.filter(r=>r>0).length, beats=excess.filter(r=>r>0).length;
    return {months,start:rows.find(r=>r.date>=cutoff)?.date,end,n:returns.length,wins,paired:excess.length,beats,
      profit:returns.length?wins/returns.length:null,beat:excess.length?beats/excess.length:null,
      median:quantile(returns,.5),p10:quantile(returns,.1),worstDD:losses.length?Math.max(...losses):null,
      ddSamples:losses.length,repair:quantile(repairs,.5),recovered:repairs.length,unrecovered};
  });
  experienceCache.set(fund,result);
  return result;
}
// Compare funds on the same weekly endpoints used by portfolio attribution.
export function mostCorrelatedPairs(holdings,path,limit=5) {
  if(path.length<3)return [];
  const sample=holdings.map(({fund})=>{
    const nav=new Map(observations(fund).map(r=>[r.date,r.nav]));
    const prices=path.map(p=>nav.get(p.date));
    if(!prices.every(v=>v>0))return null;
    const returns=prices.slice(1).map((v,i)=>v/prices[i]-1);
    const mean=returns.reduce((s,r)=>s+r,0)/returns.length;
    const centered=returns.map(r=>r-mean),scale=Math.sqrt(centered.reduce((s,v)=>s+v*v,0));
    return scale>0?{name:fund.name,unit:centered.map(v=>v/scale)}:null;
  }).filter(Boolean);
  const pairs=[];
  for(let i=0;i<sample.length;i++)for(let j=0;j<i;j++){
    const a=sample[j],b=sample[i],cor=a.unit.reduce((s,v,t)=>s+v*b.unit[t],0);
    pairs.push([a.name,b.name,Math.max(-1,Math.min(1,cor)),path.length-1]);
  }
  return pairs.sort((a,b)=>b[2]-a[2]).slice(0,limit);
}
// Each weekly component uses the weights at the start of that week, after drift.
export function contributionRows(holdings,segment,path) {
  if(path.length<2) return [];
  const rp=path.slice(1).map((p,t)=>p.value/path[t].value-1);
  const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
  const covariance=(x,y)=>{
    if(x.length<2) return null;
    const mx=mean(x),my=mean(y);
    return x.reduce((s,v,t)=>s+(v-mx)*(y[t]-my),0)/(x.length-1);
  };
  const variance=covariance(rp,rp);
  return holdings.map(({fund,weight},i)=>{
    const nav=segment.map(p=>p.rows[i][1]), ret=nav.at(-1)/nav[0]-1;
    const ri=nav.slice(1).map((v,t)=>v/nav[t]-1);
    const c=ri.map((v,t)=>weight*nav[t]/nav[0]/path[t].value*v);
    const ownVariance=covariance(ri,ri);
    return {id:fund.id,name:fund.name,code:fund.code,peerGroup:fund.tag_peer_group||fund.type,
      score:fund.R,scoreDate:fund.score_date,weight,ret,contribution:weight*ret,
      risk:variance>0?covariance(c,rp)/variance:null,
      correlation:variance>0&&ownVariance>0?Math.max(-1,Math.min(1,covariance(ri,rp)/Math.sqrt(ownVariance*variance))):null};
  });
}
