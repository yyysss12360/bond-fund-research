// Frozen signal-date scores and observed NAVs; no current-catalog or future-data admission.
const valid=x=>typeof x==='number'&&Number.isFinite(x);
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:NaN;
const sd=a=>{if(a.length<=1)return NaN;const avg=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-avg)**2,0)/(a.length-1))};
const fixedRanks=new WeakMap();
function ordered(funds,values){
 return funds.map((_,i)=>i).filter(i=>valid(values[i])).sort((a,b)=>values[b]-values[a]||(funds[a][0]<funds[b][0]?-1:funds[a][0]>funds[b][0]?1:0));
}
function rankByColumn(funds,column){
 if(!fixedRanks.has(funds))fixedRanks.set(funds,new Map());
 const ranks=fixedRanks.get(funds);
 if(!ranks.has(column))ranks.set(column,ordered(funds,funds.map(f=>safe(f[column]))));
 return ranks.get(column);
}
const safe=x=>valid(x)?x:NaN;
const product=a=>a.reduce((p,x)=>p*x,1);
const names={pure_all:'全部纯债',long_all:'中长期',short_all:'短期',pure_rate:'利率',pure_credit:'信用',primary_all:'一级'};
export function blend(p,q,alpha){return alpha===0?safe(p):alpha===1?safe(q):valid(p)&&valid(q)?(1-alpha)*p+alpha*q:NaN;}
function performance(r,dates,fee,rf){
 const base={weeks:r.length,valid_weeks:r.filter(valid).length,gap_weeks:r.filter(x=>!valid(x)).length,start:dates[0]??null,end:dates.at(-1)??null};
 if(r.length<2||base.gap_weeks||!valid(fee))return {...base,total_return:null,annual_return:null,vol:null,sharpe:null,mdd:null,downside:null};
 let w=1-fee,peak=1,mdd=0;for(const x of r){w*=1+x;peak=Math.max(peak,w);mdd=Math.max(mdd,1-w/peak);}
 const years=(Date.parse(dates.at(-1))-Date.parse(dates[0]))/86400000/365.25,net=r.slice();net[0]=(1-fee)*(1+r[0])-1;
 const excess=net.map((x,i)=>valid(rf[dates[i]])&&valid(rf[dates[i+1]])?x-(rf[dates[i+1]]/rf[dates[i]]-1):NaN),s=sd(excess);
 return {...base,total_return:w-1,annual_return:years>0?w**(1/years)-1:null,vol:sd(net)*Math.sqrt(52),
  sharpe:net.length>=13&&excess.every(valid)&&s>1e-12?mean(excess)/s*Math.sqrt(52):null,mdd,downside:Math.sqrt(mean(net.map(x=>Math.min(x,0)**2))*52)};
}
function prevMonth(m){const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);return d.toISOString().slice(0,7);}
function nextMonth(m){const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString().slice(0,7);}
function monthly(pieces,data,year){
 const out={monthly_excess_win:null,monthly_win_n:0,monthly_comparable_n:0,monthly_gap_n:0,monthly_incomplete_n:0};
 if(!pieces.length)return out;
 const groups=new Map();for(const p of pieces){const m=p.end.slice(0,7);if(!groups.has(m))groups.set(m,[]);groups.get(m).push(p);}
 let positives=0,peerPositive=0,first=null,last=null;
 for(let month=pieces[0].end.slice(0,7);month<=pieces.at(-1).end.slice(0,7);month=nextMonth(month)){
  if(year&&month.slice(0,4)!==year)continue;const parts=groups.get(month)||[];
  if(!parts.length){out.monthly_gap_n++;continue;}
  const prior=data.month_ends[prevMonth(month)],end=data.month_ends[month];
  if(!prior||!end||parts[0].start!==prior||parts.at(-1).end!==end||end===data.calendar_end&&end.slice(0,7)===month){out.monthly_incomplete_n++;continue;}
  if(!parts.every((p,i)=>valid(p.top)&&valid(p.peer)&&(i===0||parts[i-1].end===p.start))){out.monthly_gap_n++;continue;}
  const top=product(parts.map(p=>1+p.top))-1,peer=product(parts.map(p=>1+p.peer))-1;
  out.monthly_comparable_n++;out.monthly_win_n+=+(top>peer);positives+=+(top>0);peerPositive+=+(peer>0);first??=prior;last=end;
 }
 return {...out,monthly_excess_win:out.monthly_comparable_n?out.monthly_win_n/out.monthly_comparable_n:null,
  monthly_positive_win:out.monthly_comparable_n?positives/out.monthly_comparable_n:null,
  benchmark_monthly_positive_win:out.monthly_comparable_n?peerPositive/out.monthly_comparable_n:null,monthly_start:first,monthly_end:last};
}
function clean(x){if(typeof x==='number')return valid(x)?x:null;if(Array.isArray(x))return x.map(clean);if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,clean(v)]));return x;}
export function computePersonal(data,request){
 const {dataset,alpha,risk,count,cost_bps,start,end}=request;
 if(!Object.hasOwn(names,dataset)||!valid(alpha)||alpha<0||alpha>1||!['Q_A','Q_B'].includes(risk)||!Number.isInteger(count)||count<1||count>200||![0,5,10].includes(cost_bps)||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end||start<data.status.signal_start||end>data.status.signal_end)throw Error('请选择有效的风险配比、数量和信号区间');
 const records=Object.fromEntries(['R','P','S'].map(k=>[k,{legs:[],points:{},pieces:[],previous:{},initial_cost:0}])),peerPoints={},diagnostics=[],rf=Object.fromEntries(data.risk_free);
 for(const period of data.periods){
  if(period.signal<start||period.signal>end)continue;
  const {funds,dates,prices,peer,cuts,daily_prices}=period,qi=risk==='Q_A'?5:6;
  const scores=funds.map(f=>blend(f[4],f[qi],alpha));
  dates.slice(1).forEach((d,i)=>peerPoints[d]=safe(peer[i]));
  const diag={signal:period.signal,start:dates[0],end:dates.at(-1),pool_n:funds.length,P_n:funds.filter(f=>valid(f[4])).length,R_n:funds.filter(f=>valid(f[3])).length,Q_n:funds.filter(f=>valid(f[qi])).length,S_n:scores.filter(valid).length,peer_pair_min:period.peer_pair_min,historical_not_current_catalog:period.historical_not_current_catalog};
  for(const [method,record] of Object.entries(records)){
   const column=method==='R'?3:method==='P'||alpha===0?4:alpha===1?qi:null;
   const chosen=(column===null?ordered(funds,scores):rankByColumn(funds,column)).slice(0,count),codes=chosen.map(i=>funds[i][0]);
   const target=Object.fromEntries(codes.map(c=>[c,1/count]));
   const turnover=record.previous===null?NaN:[...new Set([...Object.keys(target),...Object.keys(record.previous)])].reduce((s,c)=>s+Math.abs((target[c]||0)-(record.previous[c]||0)),0);
   let fee=valid(turnover)?turnover*cost_bps/10000:cost_bps===0?0:NaN;
   const selected=prices.map(row=>chosen.map(i=>safe(row[i])));
   const path=selected.map(row=>chosen.length===count?mean(row.map((v,i)=>v/selected[0][i])):NaN);
   if(chosen.length!==count)fee=NaN;
   const weekly=path.slice(1).map((v,i)=>v/path[i]-1);
   if(record.legs.length)record.points[dates[0]]=(1+safe(record.points[dates[0]]))*(1-fee)-1;else record.initial_cost=fee;
   dates.slice(1).forEach((d,i)=>record.points[d]=weekly[i]);
   if(codes.length&&selected[0].every(x=>valid(x)&&x>0)&&selected.at(-1).every(valid)){
    const rel=selected.at(-1).map((v,i)=>v/selected[0][i]),total=rel.reduce((s,x)=>s+x,0);record.previous=Object.fromEntries(codes.map((c,i)=>[c,rel[i]/total]));
   }else record.previous=null;
   const last=selected.at(-1),available=last.filter(valid).length;
   const leg={signal:period.signal,start:dates[0],end:dates.at(-1),N:count,top_codes:codes.join('|'),ids:chosen.map(i=>funds[i][1]),names:chosen.map(i=>funds[i][2]),turnover,cost:fee,gross_return:path.at(-1)-1,return:(1-fee)*path.at(-1)-1,gap:!weekly.every(valid),selected_n:codes.length,scope_n:funds.length,method,ending_available_n:available,ending_target_weight_coverage:available/count,missing_ending_codes:codes.filter((_,i)=>!valid(last[i])),missing_ending_names:chosen.filter((_,i)=>!valid(last[i])).map(i=>funds[i][2])};
   const dp=daily_prices.map(row=>chosen.map(i=>safe(row[i]))),dpValid=codes.length&&dp[0].every(x=>valid(x)&&x>0),dw=dp.map(row=>dpValid&&row.every(valid)?mean(row.map((v,i)=>v/dp[0][i])):NaN);
   const pieces=cuts.slice(1).map((b,i)=>{const a=cuts[i],good=weekly.every((r,j)=>dates[j+1]<=a||dates[j]>=b||valid(r));return {start:a,end:b,top:good&&valid(dw[i])&&valid(dw[i+1])?dw[i+1]/dw[i]-1:NaN,peer:safe(period.peer_pieces[i])};});
   if(record.pieces.length&&record.pieces.at(-1).end===dates[0])record.pieces.at(-1).top=(1+record.pieces.at(-1).top)*(1-fee)-1;else if(pieces.length)pieces[0].top=(1+pieces[0].top)*(1-fee)-1;
   record.pieces.push(...pieces);record.legs.push(leg);diag[method+'_selected_n']=codes.length;
  }
  diagnostics.push(diag);
 }
 if(!diagnostics.length)throw Error('该区间暂无可执行的周频持有段');
 const ends=Object.keys(peerPoints).sort(),dates=[diagnostics[0].start,...ends],allReturns={peer:ends.map(d=>peerPoints[d])};
 for(const [k,r]of Object.entries(records))allReturns[k]=ends.map(d=>safe(r.points[d]));
 let lastValid=0;for(let i=0;i<ends.length;i++)if(Object.values(allReturns).every(r=>valid(r[i])))lastValid=i+1;
 const mainDates=dates.slice(0,lastValid+1),statisticsEnd=mainDates.at(-1),summary={},curves={},annual=[];
 for(const [k,r]of Object.entries(records))summary[k]={...performance(allReturns[k].slice(0,lastValid),mainDates,r.initial_cost,rf),...monthly(r.pieces,data),mean_turnover:mean(r.legs.map(x=>x.turnover).filter(valid)),gap_holding_periods:r.legs.filter(x=>x.gap).length,holding_periods:r.legs.length,latest_observed_end:dates.at(-1),pending_weeks:ends.length-lastValid};
 summary.peer=performance(allReturns.peer.slice(0,lastValid),mainDates,0,rf);
 for(const [k,r]of Object.entries(allReturns)){let w=k==='peer'?1:1-records[k].initial_cost;curves[k]=[[dates[0],1],...r.map((v,i)=>[dates[i+1],w*=1+v])];}
 for(const year of [...new Set(ends.map(d=>d.slice(0,4)))].sort()){
  const positions=ends.map((d,i)=>i).filter(i=>ends[i].startsWith(year)&&ends[i]<=statisticsEnd);if(!positions.length)continue;
  const yd=[dates[positions[0]],...positions.map(i=>ends[i])],methods={};
  for(const [k,r]of Object.entries(allReturns))methods[k]={...performance(positions.map(i=>r[i]),yd,k!=='peer'&&positions[0]===0?records[k].initial_cost:0,rf),...(k==='peer'?{}:monthly(records[k].pieces,data,year))};
  annual.push({year,partial:year===ends.at(-1).slice(0,4)&&ends.at(-1).slice(5)<'12-25',methods});
 }
 return clean({version:data.status.version,run_id:'browser',source_signature:data.source_signature,request,summary,annual,curves,holdings:Object.fromEntries(Object.entries(records).map(([k,v])=>[k,v.legs])),diagnostics,
  latest_observation:{date:dates.at(-1),statistics_end:statisticsEnd,pending_weeks:ends.length-lastValid,methods:Object.fromEntries(Object.entries(records).map(([k,v])=>[k,v.legs.at(-1)])),peer_valid_weeks:allReturns.peer.slice(lastValid).filter(valid).length},
  metadata:{start:dates[0],end:statisticsEnd,latest_observation_end:dates.at(-1),benchmark:names[dataset]+'同类平均',frequency:'周频',risk_free_rate:'滞后1年期国债',sharpe_method:data.status.sharpe_method,cost_bps,manual:true,score_version:data.status.score_version,calculation:'browser'}});
}
