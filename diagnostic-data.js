import {contributionRows} from './holding-analysis.mjs';
import {sharpeFromPairs} from './sharpe-protocol.js';
// Read-only, evidence-based diagnostics. No score, tag or portfolio is rewritten.
import {projectGrade,projectRating,gradeDescription,GRADE_RULE_TEXT} from './ratings.js';

export const DIAGNOSTIC_WINDOWS=[{key:'3m',label:'近3个月'},{key:'1y',label:'近1年'},{key:'2y',label:'近2年'},{key:'3y',label:'近3年'},{key:'5y',label:'近5年'}];
export const PORTFOLIO_WINDOWS=DIAGNOSTIC_WINDOWS.filter(w=>['1y','2y','3y'].includes(w.key));
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const day=s=>typeof s==='string'?s.slice(0,10):null;
const stamp=s=>s?Date.parse(day(s)+'T00:00:00Z'):NaN;
const days=(a,b)=>(stamp(b)-stamp(a))/86400000;
const median=values=>{const a=values.filter(finite).slice().sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.ceil((a.length-1)/2)])/2:null;};
const average=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const variance=a=>{if(a.length<2)return null;const avg=average(a);return a.reduce((s,v)=>s+(v-avg)**2,0)/(a.length-1);};
const pct=v=>finite(v)?(v*100).toFixed(2)+'%':'未披露';
const windowKey=w=>DIAGNOSTIC_WINDOWS.some(x=>x.key===w)?w:'1y';
const unique=funds=>[...new Map((funds||[]).filter(f=>f&&f.id).map(f=>[f.id,f])).values()];
const evidence=(id,title,text,proof={})=>({id,title,text,evidence:proof});
export function diagnosticPeerGroup(fund){
 if(fund?.type==='一级债基')return '一级债基';
 if(!['中长期纯债','短债'].includes(fund?.type))return null;
 return fund.style==='利率型'?'纯债利率型':fund.style==='信用型'?'纯债信用型':null;
}
const DEFS=[
 ['annual','年化收益','high','percent'],['ret','累计收益','high','percent'],
 ['mdd','最大回撤','low','percent'],['vol','年化总波动','low','percent'],
 ['down','年化绝对下行波动','low','percent'],['sharpe','夏普比率','high','ratio'],
 ['calmar','卡玛比率','high','ratio'],['win','正收益周胜率','high','percent'],
];
function coverage(metric){
 if(!metric)return 'missing';
 if(metric.has_gaps===true)return 'gaps';
 if(metric.full_window!==true)return 'partial';
 return 'full';
}
// The current catalog is immutable. Share its peer sets across holdings and recalculations.
const peerGroups=new WeakMap(), metricGroups=new WeakMap();
function peersFor(fund,funds,group,window){
 if(!group)return [];
 let index=peerGroups.get(funds);
 if(!index){
  const byId=new Map(),groups=new Map();
  for(const f of unique(funds)){
   byId.set(f.id,f);
   const g=diagnosticPeerGroup(f);
   if(!groups.has(g))groups.set(g,[]);
   groups.get(g).push(f);
  }
  peerGroups.set(funds,index={byId,groups});
 }
 const f=index.byId.get(fund.id),a=f?.metrics?.[window],b=fund.metrics?.[window];
 const same=f&&diagnosticPeerGroup(f)===group&&f.amortized===fund.amortized&&
  ['has_gaps','full_window','start','end','start_week','end_week',...DEFS.map(d=>d[0])].every(k=>a?.[k]===b?.[k]);
 const groupRows=index.groups.get(group)||[];
 return same?groupRows:[...groupRows.filter(v=>v.id!==fund.id),fund];
}
function peerStats(peers,key,window,own){
 let cache=metricGroups.get(peers);
 if(!cache)metricGroups.set(peers,cache=new Map());
 const id=JSON.stringify([window,key,own?.start_week,own?.end_week]);
 if(cache.has(id))return cache.get(id);
 const endpoints=peers.filter(f=>f.amortized!==1).map(f=>f.metrics?.[window])
  .filter(m=>coverage(m)==='full'&&finite(m[key])&&m.start_week===own?.start_week&&m.end_week===own?.end_week);
 const values=endpoints.map(m=>m[key]).sort((a,b)=>a-b);
 const starts=endpoints.map(m=>m.start).filter(Boolean).sort(),ends=endpoints.map(m=>m.end).filter(Boolean).sort();
 const result={values,peerMedian:values.length?(values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2:null,
  starts,ends,common:endpoints.every(m=>m.start===endpoints[0].start&&m.end===endpoints[0].end),first:endpoints[0]};
 if(cache.size>=160)cache.delete(cache.keys().next().value);
 cache.set(id,result);
 return result;
}
function bound(values,value,inclusive){
 let lo=0,hi=values.length;
 while(lo<hi){const i=(lo+hi)>>>1;if(values[i]<value||(inclusive&&values[i]===value))lo=i+1;else hi=i;}
 return lo;
}
function metricEvidence(fund,peers,key,label,direction,unit,window){
 const own=fund.metrics?.[window],value=finite(own?.[key])?own[key]:null;
 const {values,peerMedian,starts,ends,common,first}=peerStats(peers,key,window,own),ownCoverage=coverage(own);
 const comparable=value!==null&&ownCoverage==='full'&&fund.amortized!==1&&values.length>=2;
 let percentile=null;
 if(comparable){
  const left=bound(values,value,false),right=bound(values,value,true);
  percentile=100*((direction==='high'?left:values.length-right)+(right-left)/2)/values.length;
 }
 return {key,label,value,peerMedian,peerCount:values.length,percentile,direction,unit,
  basis:'同类去重产品；完整无缺口窗口、相同目标起止周。真实净值日期可能不同，分位仅为描述性横比，非统一真实日收益回测。',
  date:day(own?.end),start:day(own?.start),end:day(own?.end),startWeek:own?.start_week||null,endWeek:own?.end_week||null,
  fullWindow:own?.full_window===true,coverageStatus:ownCoverage,hasGaps:own?.has_gaps===true,observations:own?.observations??null,n:own?.n??null,
  coverageRatio:finite(own?.coverage_ratio)?own.coverage_ratio:null,comparable,
  status:value===null?'missing':fund.amortized===1?'amortized':ownCoverage==='full'&&values.length<2?'insufficient_peers':ownCoverage,
  peerActualDates:{startMin:starts[0]||null,startMax:starts.at(-1)||null,endMin:ends[0]||null,endMax:ends.at(-1)||null},
  exactActualEndpoints:!!own&&common&&(!first||(first.start===own.start&&first.end===own.end)),sampling:own?.sampling||'周频真实净值'};
}
function anomalyEvidence(fund){
 const metric=fund.metrics?.['1y'],rows=Array.isArray(fund.nav)?fund.nav:[],events=[];let pairs=0,skipped=0;
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i];
  if(!metric?.start_week||!metric?.end_week||a[0]<metric.start_week||b[0]>metric.end_week)continue;
  if(days(a[0],b[0])<=0||!finite(a[1])||!finite(b[1])||a[1]<=0||b[1]<=0||!a[2]||!b[2]||days(a[2],b[2])<=0){skipped++;continue;}
  const ret=b[1]/a[1]-1;pairs++;
  if(Math.abs(ret)>.03)events.push({start:day(a[2]),end:day(b[2]),week:b[0],value:ret});
 }
 const declared=typeof fund.anomaly_1y==='boolean'?fund.anomaly_1y:null;
 return {window:'1y',threshold:.03,declared,detected:events.length>0,triggered:declared===true||events.length>0,events,pairs,skippedPairs:skipped,
  available:declared!==null||pairs>0,status:declared===null&&pairs===0?'unknown':declared===true||events.length?'review':'not_triggered',
  start:metric?.start||null,end:metric?.end||null,
  basis:'固定近1年单周复权净值收益绝对值严格超过3%；仅核查标记，不直接认定净值错误或删收益。可见点复核不跨缺失周，不随诊断窗口切换。'};
}
function durationEvidence(fund){
 const meta=fund.duration_history_meta||{},value=finite(fund.duration)?fund.duration:null;
 return {value,date:day(fund.duration_date),latestNavDate:day(meta.latest_nav_date||fund.nav_date),
  stale:value!==null&&((meta.latest_status&&meta.latest_status!=='已估算')||!!fund.duration_date&&!!fund.nav_date&&fund.duration_date<fund.nav_date),
  status:meta.latest_status||(value===null?'无可计算久期':'最近真实估计'),
  label:value===null?'暂无久期':value<=3?'短久期':'中长久期',basis:'净资产口径的高频久期；估计日独立保留。久期高低表示利率敏感度，不直接代表投资优劣。'};
}
function exposures(fund){
 return [
  {key:'duration',label:'高频久期',value:finite(fund.duration)?fund.duration:null,unit:'year',date:day(fund.duration_date),basis:'利率敏感度，中性暴露；不按久期高低判优劣'},
  {key:'rate_share',label:'利率债占债券总额',value:finite(fund.rate_share)?fund.rate_share:null,unit:'percent',date:day(fund.style_date),basis:'国债＋央票＋政策性金融债＋地方债／不含ABS债券总额'},
  {key:'leverage',label:'资产杠杆',value:finite(fund.leverage)?fund.leverage:null,unit:'ratio',date:day(fund.size_date),basis:'披露资产杠杆，中性暴露，不与模型β混称'},
  {key:'size',label:'净资产规模',value:finite(fund.size)?fund.size:null,unit:'yuan',date:day(fund.size_date),basis:'披露净资产，实际报告期'},
  {key:'institution',label:'机构持有占比',value:finite(fund.institution)?fund.institution/100:null,unit:'percent',date:day(fund.institution_date),basis:fund.institution_basis||'产品全份额合计口径'},
  {key:'concentration',label:'已披露单一持有人期末占比',value:finite(fund.concentration)?fund.concentration/100:null,unit:'percent',date:day(fund.concentration_date||fund.holder_date),basis:'当前采用的实际披露值；并非把未披露解释为0。可投判断复用页面既定规则。'},
 ];
}
export function buildDiagnostic(fund,funds,{window='1y'}={}){
 window=windowKey(window);
 const peerGroup=diagnosticPeerGroup(fund),peers=peersFor(fund,funds||[],peerGroup,window);
 const scores=['R','P','Q'].map((key,i)=>({key,label:['综合评分','收益评分','风险评分'][i],value:finite(fund[key])?fund[key]:null,
  rating:projectRating(fund[key]),basis:gradeDescription(fund,key),date:day(fund.score_date)}));
 const metrics=DEFS.map(def=>metricEvidence(fund,peers,...def,window));
 const strengths=[],concerns=[],checks=[];
 for(const m of metrics){
  if(m.key==='ret')continue; // Same return dimension already described by annual return.
  if(m.comparable&&m.peerCount>=20&&m.percentile>=80)strengths.push(evidence('metric-'+m.key,m.label+'处于同类较好区间','该指标方向调整后的同类分位为'+m.percentile.toFixed(1)+'%，比较'+m.peerCount+'个有效产品。',m));
  else if(m.comparable&&m.peerCount>=20&&m.percentile<=20)concerns.push(evidence('metric-'+m.key,m.label+'处于同类较弱区间','该指标方向调整后的同类分位为'+m.percentile.toFixed(1)+'%；属于历史描述，不能单独推断未来表现。',m));
 }
 if(!peerGroup)checks.push(evidence('missing-peer','尚无可用同类分组','纯债缺少有效利率/信用风格时不强行分组。'));
 if(fund.amortized===1)checks.push(evidence('amortized','已知摊余成本产品单列','历史收益仍展示，不把平滑净值风险直接与市值法产品排名比较。'));
 const own=fund.metrics?.[window];
 if(coverage(own)!=='full')checks.push(evidence('coverage','仅有部分历史或窗口存在缺口','自身指标保留真实起止日期；不授予完整窗口同类分位。',{window,start:own?.start||null,end:own?.end||null,status:coverage(own),n:own?.n??null}));
 const unavailable=metrics.filter(m=>m.value===null).map(m=>m.label);
 if(unavailable.length)checks.push(evidence('missing-metrics','部分指标暂无可计算值',unavailable.join('、')+'保持空值，不视为0。',{metrics:unavailable}));
 if(scores.some(s=>s.value===null))checks.push(evidence('missing-score','原评分覆盖不完整','仅展示已存在的项目评分，不使用绩效指标补造评分。'));
 const anomaly=anomalyEvidence(fund),duration=durationEvidence(fund);
 if(anomaly.triggered)checks.push(evidence('nav-anomaly','近1年存在单周收益核查标记','需核查复权、分红或一次性收益原因；标记本身不证明数据错误。',anomaly));
 else if(!anomaly.available)checks.push(evidence('nav-anomaly-unknown','净值异常状态暂不可判断','没有足够观测，不表述为“无异常”。',anomaly));
 if(duration.stale)checks.push(evidence('duration-stale','久期为较早的最近可估计值','最后估计日 '+duration.date+'；最新净值日 '+(duration.latestNavDate||'未披露')+'，两者不能混称。',duration));
 const tagEvidence=fund.detail_v3?.tag_evidence||fund.tag_evidence||[];
 return {kind:'fund',fund:{id:fund.id,code:fund.code,name:fund.name,type:fund.type,style:fund.style},window,
  windowLabel:DIAGNOSTIC_WINDOWS.find(w=>w.key===window).label,peerGroup,peerUniverseCount:peers.length,scores,metrics,strengths,concerns,checks,
  exposures:exposures(fund),anomaly,duration,tags:[...(fund.tags||[])],tagEvidence,
  summary:{strengths:strengths.length,concerns:concerns.length,checks:checks.length,comparableMetrics:metrics.filter(m=>m.comparable).length,
   text:'按既有评分、历史绩效和实际披露数据形成诊断，不生成额外健康分。'},
  method:{score:'原P/R/Q与现行评级规则原样展示：'+GRADE_RULE_TEXT,peer:'纯债利率型、纯债信用型、一级债基整体；产品去重，已知摊余成本单列。',
   percentile:'指标高优/低优方向统一后，中位秩分位0—100；并列取中位。至少20个有效产品才触发前/后20%文字判断。',
   coverage:'完整无缺口且同目标周窗口作描述性横比；真实净值日可略有不同并列出范围。短历史显示自身值，不给完整期分位。',
   decision:'描述性诊断，不预测收益，不自动改变现行评分、标签或可投标准。'}};
}

function normalizeHoldings(loadedFunds,weights){
 const rawFunds=(loadedFunds||[]).filter(f=>f?.id),list=Array.isArray(weights)?rawFunds:unique(rawFunds);
 if(!list.length)throw Error('请先选择至少一只基金');
 if(Array.isArray(weights)&&weights.length!==list.length)throw Error('权重数量与输入基金数量不一致');
 const supplied=weights!=null,merged=new Map();
 list.forEach((fund,i)=>{const value=supplied?(Array.isArray(weights)?weights[i]:weights[fund.id]??weights[fund.code]):1;
  if(!finite(value)||value<0)throw Error('权重须为非负有限数值；缺失不能默认为0');
  const item=merged.get(fund.id)||{fund,inputWeight:0};item.inputWeight+=value;merged.set(fund.id,item);});
 const total=[...merged.values()].reduce((s,h)=>s+h.inputWeight,0);if(total<=0)throw Error('组合总权重必须大于0');
 return [...merged.values()].filter(h=>h.inputWeight>0).map(h=>({...h,weight:h.inputWeight/total}));
}
// A new published snapshot always gets new arrays, so no dates survive a refresh.
const durationCache=new WeakMap();
function durationPoints(series){
 if(!Array.isArray(series))return new Map();
 let map=durationCache.get(series);
 if(!map){
  map=new Map();
  for(const point of series)if(finite(point.value)&&point.value>0)map.set(point.date,point.value);
  durationCache.set(series,map);
 }
 return map;
}
export function portfolioDurationEvidence(loadedFunds,weights,options={}){
 const holdings=normalizeHoldings(loadedFunds,weights),cutoff=options.cutoff||'9999-12-31';
 const validDays=new Set();
 const histories=holdings.map(h=>{
   const history=h.fund.detail_v3?.duration_history,points=durationPoints(history?.high_frequency);
   for(const day of points.keys())if(day<=cutoff)validDays.add(day);
   return {...h,methodId:history?.high_frequency_meta?.method_id,points};
 });
 const dates=[...validDays].sort().reverse();
 const date=options.date&&options.date<=cutoff?options.date:dates[0]||null;
 const covered=histories.filter(h=>h.points.has(date)),coveredWeight=covered.reduce((s,h)=>s+h.weight,0);
 const contribution=covered.length?covered.reduce((s,h)=>s+h.weight*h.points.get(date),0):null;
 const fullCoverageDate=dates.find(d=>histories.every(h=>h.points.has(d)))||null;
 return {key:'duration',date,cutoff,dates,fullCoverageDate,value:coveredWeight>=1-1e-10?contribution:null,contribution,coveredWeight,
  knownProducts:covered.length,totalProducts:histories.length,methodIds:[...new Set(covered.map(h=>h.methodId).filter(Boolean))],
  holdings:histories.map(h=>({id:h.fund.id,weight:h.weight,date,value:h.points.get(date)??null,methodId:h.methodId})),
  basis:'同一真实估计日的高频久期按原持仓权重加权；缺失不按0、不重新归一。覆盖不足时仅显示已知持仓贡献。'};
}
export function pathStats(path,key='value'){
 if(path.length<2)return null;
 const rr=path.slice(1).map((p,i)=>p[key]/path[i][key]-1),span=days(path[0].date,path.at(-1).date),ret=path.at(-1)[key]/path[0][key]-1;
 let peak=path[0][key],mdd=0;for(const p of path){peak=Math.max(peak,p[key]);mdd=Math.max(mdd,1-p[key]/peak);}
 const vol=rr.length>1?Math.sqrt(variance(rr)*52):null,annual=span>0?(1+ret)**(365.25/span)-1:null;
 return {ret,annual,vol,mdd,down:Math.sqrt(average(rr.map(r=>Math.min(r,0)**2))*52),sharpe:sharpeFromPairs(rr,path.slice(1).map((p,i)=>[path[i].date,p.date])),
  calmar:mdd>0&&annual!==null?annual/mdd:null,win:rr.filter(r=>r>0).length/rr.length,n:rr.length,actualDays:span,rf:'滞后1年期国债',annualizationPeriods:52};
}
const PERF_DEFS=[['ret','累计收益','percent'],['annual','年化收益','percent'],['vol','年化波动','percent'],['mdd','最大回撤','percent'],['sharpe','夏普比率','ratio'],['excessWin','超额周胜率','percent']];
export function portfolioHistory(holdings,window,options={}){
 // The published NAV files carry the same complete market-week index (including
 // explicit null fund observations). The separate source-calendar option also
 // makes a week missing from *all* selected input files observable.
 const explicit=options.weekCalendar?.weeks||options.weekCalendar||options.calendarWeeks;
 const sourceWeeks=Array.isArray(explicit)?explicit:(holdings[0]?.fund.nav||[]).map(p=>p[0]);
 const allWeeks=[...new Set(sourceWeeks)].sort();
 const calendarsMatch=Array.isArray(explicit)||holdings.every(h=>JSON.stringify((h.fund.nav||[]).map(p=>p[0]))===JSON.stringify(sourceWeeks));
 const desiredEnd=options.endWeek||allWeeks.at(-1)||null;
 const startDate=desiredEnd?new Date(stamp(desiredEnd)):null;
 if(startDate){if(window==='3m')startDate.setUTCMonth(startDate.getUTCMonth()-3);else startDate.setUTCFullYear(startDate.getUTCFullYear()-Number(window.slice(0,-1)));}
 const desiredStart=options.startWeek||(startDate?startDate.toISOString().slice(0,10):null);
 const emptyMetrics=()=>PERF_DEFS.map(([key,label,unit])=>({key,label,unit,direction:['vol','mdd'].includes(key)?'low':'high',value:null,benchmark:null,difference:null}));
 const base={metrics:emptyMetrics(),rawMetrics:null,benchmarkMetrics:null,path:[],series:[],start:null,end:null,n:0,wins:0,comparableWeeks:0,
  fullWindow:false,status:'insufficient',gaps:[],requestedStart:desiredStart,requestedEnd:desiredEnd,
  basis:'当前持仓历史模拟；真实共同净值端点，初始目标权重固定后买入持有并自然漂移。基准为相应纯债利率/信用、一级整体同类平均按同初始权重合成；不是调仓回测。'};
 if(!calendarsMatch)return {...base,reason:'持仓周索引不一致，需传入完整真实周日历以识别遗漏周'};
 if(!desiredStart||holdings.some(h=>!Array.isArray(h.fund.nav)||!h.fund.comparison?.points))return {...base,reason:'部分基金缺少真实周净值或同类比较序列'};
 const maps=holdings.map(h=>new Map(h.fund.nav.map(p=>[p[0],p]))),benchMaps=holdings.map(h=>new Map(h.fund.comparison.points.map(p=>[p[0],p])));
 const points=allWeeks.filter(w=>w>=desiredStart&&w<=desiredEnd).map(week=>{const rows=maps.map(m=>m.get(week)),benchRows=benchMaps.map(m=>m.get(week)),benches=benchRows.map((p,i)=>p?.[holdings[i].fund.type==='一级债基'?3:2]);
  const navOK=rows.every(p=>p&&finite(p[1])&&p[1]>0&&p[2]),dateOK=navOK&&new Set(rows.map(p=>p[2])).size===1,benchOK=benches.every(v=>finite(v)&&v>0);
  return {week,rows,benchRows,benches,date:dateOK?rows[0][2]:null,valid:dateOK&&benchOK,
   reason:!navOK?'缺少持仓净值':!dateOK?'真实净值日期不一致':!benchOK?'缺少对应同类基准':'可比'};});
 for(let i=1;i<points.length;i++)if(points[i].valid&&points[i-1].valid&&days(points[i-1].date,points[i].date)<=0){points[i].valid=false;points[i].reason='真实净值日期重复或倒序';}
 let last=points.length-1;while(last>=0&&!points[last].valid)last--;
 let first=last;while(first>0&&points[first-1].valid)first--;
 const gaps=points.filter(p=>!p.valid).map(p=>({week:p.week,reason:p.reason}));
 if(last-first<1)return {...base,gaps,reason:'最近连续共同可比段不足两个端点'};
 const segment=points.slice(first,last+1),initial=segment[0].rows.map(p=>p[1]),benchInitial=segment[0].benches;
 // The stored comparison must describe the same fund NAV increments, not an
 // unrelated series with a matching week label. Tiny CSV rounding is tolerated.
 const badPairs=[];
 for(let j=1;j<segment.length;j++)for(let i=0;i<holdings.length;i++){
  const a=segment[j-1],b=segment[j],navRet=b.rows[i][1]/a.rows[i][1]-1,compRet=b.benchRows[i][1]/a.benchRows[i][1]-1;
  if(!finite(compRet)||Math.abs(navRet-compRet)>2e-6)badPairs.push({code:holdings[i].fund.code,week:b.week,reason:'基金比较序列与真实净值收益不一致'});
 }
 if(badPairs.length)return {...base,gaps:[...gaps,...badPairs],reason:'真实端点配对核验未通过，不混合不同基金收益序列'};
 const path=segment.map(p=>({week:p.week,date:p.date,value:holdings.reduce((s,h,i)=>s+h.weight*p.rows[i][1]/initial[i],0),benchmark:holdings.reduce((s,h,i)=>s+h.weight*p.benches[i]/benchInitial[i],0)}));
 const rawMetrics=pathStats(path),benchmarkMetrics=pathStats(path,'benchmark'),n=path.length-1;
 const wins=path.slice(1).filter((p,i)=>p.value/path[i].value-1>p.benchmark/path[i].benchmark-1).length;
 rawMetrics.excessWin=wins/n;
 const fullWindow=first===0&&last===points.length-1&&days(desiredStart,path[0].week)<=7&&path.at(-1).week===desiredEnd;
 const metrics=PERF_DEFS.map(([key,label,unit])=>({key,label,unit,direction:['vol','mdd'].includes(key)?'low':'high',value:rawMetrics[key],benchmark:key==='excessWin'?null:benchmarkMetrics[key],difference:key==='excessWin'?null:finite(rawMetrics[key])&&finite(benchmarkMetrics[key])?rawMetrics[key]-benchmarkMetrics[key]:null}));
 return {...base,status:fullWindow?'complete':'available_segment',fullWindow,path,metrics,rawMetrics,benchmarkMetrics,contributions:contributionRows(holdings,segment,path),start:path[0].date,end:path.at(-1).date,
  startWeek:path[0].week,endWeek:path.at(-1).week,n,wins,comparableWeeks:n,gaps,excludedLeadingWeeks:first,excludedTrailingWeeks:points.length-1-last,
  series:[{name:'当前组合',color:'#246da8',points:path.map(p=>[p.date,p.value])},{name:'类别加权同类均值',color:'#bf8b42',points:path.map(p=>[p.date,p.benchmark])}],
  finalWeights:holdings.map((h,i)=>({id:h.fund.id,weight:h.weight*segment.at(-1).rows[i][1]/initial[i]/path.at(-1).value})),
  note:fullWindow?'目标窗口共同可比历史。':'仅显示最近连续可比段，不能称作完整'+window+'业绩；排除部分及原因另列。'};
}
export function holdingYearExcessWin(fund,options={}){
 const p=portfolioHistory([{fund,weight:1,inputWeight:1}],'1y',{...options,startWeek:undefined,endWeek:undefined});
 return {value:p.n>0?p.wins/p.n:null,wins:p.n>0?p.wins:null,n:p.n,start:p.start,end:p.end,startWeek:p.startWeek||null,endWeek:p.endWeek||null,
  fullWindow:p.fullWindow,status:p.status,peerGroup:diagnosticPeerGroup(fund),
  basis:'近1年实际共同区间，基金周收益严格超过纯债同风格／一级整体同类均值；持平计入分母。采用组合分析三组口径，未复用旧一级风格胜率。'};
}
const volBand=value=>!finite(value)?null:[.0035,.0055,.0083,.0125].filter(c=>value>=c).length;
function eligibility(fund,callback){const value=callback?.(fund);return value===true||['通过','可投','pass'].includes(value?.status)?'pass':value===false||['不通过','不可投','fail'].includes(value?.status)?'fail':'unknown';}
function excessYear(fund){
 const p=fund.comparison?.performance?.['1y'],a=p?.fund,b=p?.[fund.type==='一级债基'?'market':'peer'];
 if(!a||!b||coverage(a)!=='full'||coverage(b)!=='full'||a.start!==b.start||a.end!==b.end||!finite(a.ret)||!finite(b.ret))return null;
 return {value:a.ret-b.ret,start:a.start,end:a.end,startWeek:a.start_week,endWeek:a.end_week,n:a.n,basis:'近1年真实共同区间累计收益差，纯债同风格均值／一级整体均值。'};
}
export function replacementCandidates(holdings,universe,candidateFunds,admission,goal='rating'){
 const held=new Set(holdings.map(h=>h.fund.id)),details=new Map([...holdings.map(h=>h.fund),...(candidateFunds||[])].map(f=>[f.id,f])),pending=new Set();
 const eligibleByGroup=new Map();
 for(const f of unique(universe)){
  const group=diagnosticPeerGroup(f);
  if(!group||f.amortized===1||eligibility(f,admission)!=='pass')continue;
  if(!eligibleByGroup.has(group))eligibleByGroup.set(group,[]);
  const vol=f.metrics?.['1y']?.vol??null;
  if(goal==='volatility'&&(!finite(vol)||!finite(f.R)))continue;
  eligibleByGroup.get(group).push({fund:f,vol,band:volBand(vol),eligible:'pass'});
 }
 // Ranking is identical for every holding in a given peer group and volatility band.
 // Keep this index local so that a change in the investor's criteria always takes effect.
 const orders=new Map(),excess=new Map();
 function candidatesFor(group,band){
  const key=group+'|'+band;
  if(!orders.has(key)){
   const pool=(eligibleByGroup.get(group)||[]).map(p=>({...p,tier:p.band===band?0:1}));
   pool.sort((a,b)=>goal==='volatility'?(a.vol-b.vol||b.fund.R-a.fund.R):
    ((b.fund.R??-1)-(a.fund.R??-1)||a.tier-b.tier||a.fund.id.localeCompare(b.fund.id)));
   orders.set(key,pool);
  }
  return orders.get(key);
 }
 const result=holdings.filter(h=>goal!=='eligibility'||eligibility(h.fund,admission)!=='pass').map(h=>{
  const f=h.fund,group=diagnosticPeerGroup(f),base=excessYear(f),vol=f.metrics?.['1y']?.vol,band=volBand(vol);
  const candidates=[];
  let searched=0,loadedCandidates=0,unread=0;
  for(const p of candidatesFor(group,band)){
   const c=p.fund,cv=p.vol;
   if(c.id===f.id)continue;
   if(goal==='eligibility'){
    if(finite(f.R)&&(!finite(c.R)||c.score_date!==f.score_date||c.R<f.R))continue;
    if(finite(vol)&&(!finite(cv)||cv>vol))continue;
   }else{
    if(!finite(f.R)||!finite(c.R)||c.score_date!==f.score_date||!finite(vol)||!finite(cv))continue;
    if(goal==='volatility'?cv>=vol||c.R<f.R:c.R<f.R+2||cv>vol)continue;
   }
   searched++;
   const detail=details.get(c.id);
   if(!detail){
    if(unread++<10&&pending.size<60)pending.add(c.id);
    continue;
   }
   loadedCandidates++;
   if(!excess.has(c.id))excess.set(c.id,excessYear(detail));
   const ex=excess.get(c.id);
   if(goal!=='eligibility'&&(!base||!ex||ex.start!==base.start||ex.end!==base.end||(goal==='rating'?ex.value<=base.value:ex.value<base.value)))continue;

   candidates.push({id:p.fund.id,code:p.fund.code,name:p.fund.name,peerGroup:group,R:p.fund.R,P:p.fund.P,Q:p.fund.Q,vol:p.vol,volBand:p.band,
    annualExcess:ex?.value??null,excess:ex,eligible:p.eligible,tier:p.tier,held:held.has(p.fund.id),deltaR:finite(f.R)&&finite(p.fund.R)?p.fund.R-f.R:null,goal,
    reasons:['同类组且通过当前可投标准',...(goal==='rating'?['原综合分至少高2分','近1年总波动不高于原持仓','同实际区间累计超额更高']:goal==='volatility'?['近1年总波动严格更低','原综合分不低','同实际区间累计超额不低']:['针对原持仓未通过或待核条件','已有可比评分/波动不劣；缺失维度不作改善承诺'])],
    basis:'历史筛选证据；需另看替换前后共同区间模拟，不承诺未来改善。'});
  }
  return {id:f.id,code:f.code,peerGroup:group,baseExcess:base,candidates:candidates.filter(c=>!c.held).slice(0,5),heldCandidates:candidates.filter(c=>c.held&&c.eligible==='pass'&&c.tier===0).slice(0,2),
   searched,loadedCandidates,
   goal,reason:goal!=='eligibility'&&!base?'被替换基金缺少完整、同端点近1年超额，暂不推荐':candidates.length?'按所选目标的明确历史条件筛选；可投资格以当前自定义标准为准':'已加载候选暂无满足全部条件者，不放宽条件凑名单'};
 });
 return {replacements:result,pendingCandidateIds:[...pending]};
}
export function buildPortfolioDiagnostic(loadedFunds,weights,universe,options={}){
 const window=windowKey(options.window||'1y'),holdings=normalizeHoldings(loadedFunds,weights),admission=options.admission||options.isInvestable;
 const diagnostics=holdings.map(h=>buildDiagnostic(h.fund,universe,{window})),performance=portfolioHistory(holdings,window,options);
 const distributions=accessor=>{const m=new Map();for(const h of holdings){const name=accessor(h.fund)||'未披露',item=m.get(name)||{name,count:0,weight:0};item.count++;item.weight+=h.weight;m.set(name,item);}return [...m.values()].sort((a,b)=>b.weight-a.weight);};
 const weighted=key=>{const known=holdings.filter(h=>finite(h.fund[key])),coveredWeight=known.reduce((s,h)=>s+h.weight,0);return {key,label:{R:'持仓加权综合分',P:'持仓加权收益分',Q:'持仓加权风险分'}[key]||key,value:coveredWeight>1-1e-10?known.reduce((s,h)=>s+h.weight*h.fund[key],0):null,coveredWeight,basis:'当前目标权重加权的单只指标；不是新组合评分，缺失不重分配。'};};
 const strengths=[],concerns=[],checks=[];
 if(performance.status!=='complete')checks.push(evidence('portfolio-coverage','共同历史覆盖需留意',performance.reason||performance.note,['实际起止：'+(performance.start||'无')+' 至 '+(performance.end||'无'),'缺口或日期不一致 '+performance.gaps.length+' 处；不填0、不重配。']));
 const flagged=diagnostics.filter(d=>d.anomaly.triggered);if(flagged.length)checks.push(evidence('portfolio-anomalies','部分持仓触发近1年周收益核查',flagged.map(d=>d.fund.code).join('、'),['单周绝对收益严格超过3%；不是直接认定数据错误。']));
 const staleDuration=diagnostics.filter(d=>d.duration.stale);if(staleDuration.length)checks.push(evidence('portfolio-duration-age','部分久期来自较早的最近估计',staleDuration.map(d=>d.fund.code+'：'+d.duration.date).join('；'),['久期为中性暴露；旧估计日期不能视作当前估计。']));
 if(holdings.some(h=>h.fund.amortized===1))checks.push(evidence('portfolio-amortized','包含已知摊余成本产品','解释组合波动时须考虑估值方式差异。'));
 const hhi=holdings.reduce((s,h)=>s+h.weight*h.weight,0),largest=Math.max(...holdings.map(h=>h.weight));
 if(largest>.5)concerns.push(evidence('weight-concentration','单只基金权重超过50%','最大单只权重 '+pct(largest)+'。这是持仓集中度事实。'));
 const low=holdings.filter(h=>['D','E'].includes(projectGrade(h.fund.R))),high=holdings.filter(h=>['A','B'].includes(projectGrade(h.fund.R)));
 if(low.length)concerns.push(evidence('low-score-holdings','包含原综合评分D/E档持仓',low.length+'只，目标权重合计 '+pct(low.reduce((s,h)=>s+h.weight,0))+'；评级依据原评分，不是本次新打分。'));
 if(high.length)strengths.push(evidence('high-score-holdings','包含原综合评分A/B档持仓',high.length+'只，目标权重合计 '+pct(high.reduce((s,h)=>s+h.weight,0))+'；不等同于未来收益保证。'));
 const goal=['rating','volatility','eligibility'].includes(options.goal)?options.goal:'rating';
 const eligibilitySummary=distributions(f=>eligibility(f,admission)),candidateResult=replacementCandidates(holdings,universe,options.candidateFunds,admission,goal);
 return {kind:'portfolio',window,windowLabel:DIAGNOSTIC_WINDOWS.find(w=>w.key===window).label,
  funds:holdings.map((h,i)=>({id:h.fund.id,code:h.fund.code,name:h.fund.name,weight:h.weight,R:h.fund.R,P:h.fund.P,Q:h.fund.Q,rating:projectRating(h.fund.R),peerGroup:diagnostics[i].peerGroup,eligible:eligibility(h.fund,admission),scores:diagnostics[i].scores,metrics:diagnostics[i].metrics,diagnostic:diagnostics[i],performance:portfolioHistory([{...h,weight:1}],window,options),excessWeekly1y:holdingYearExcessWin(h.fund,options)})),
  weights:holdings.map(h=>({id:h.fund.id,weight:h.weight})),peerGroups:distributions(diagnosticPeerGroup),ratingDistribution:distributions(f=>projectRating(f.R)),gradeDistribution:distributions(f=>projectGrade(f.R)),typeDistribution:distributions(f=>f.type),eligibility:eligibilitySummary,
  concentration:{largestWeight:largest,top3Weight:holdings.map(h=>h.weight).sort((a,b)=>b-a).slice(0,3).reduce((s,w)=>s+w,0),hhi,effectiveHoldings:1/hhi,companies:distributions(f=>f.company)},
  weightedScores:['R','P','Q'].map(weighted),exposures:{duration:portfolioDurationEvidence(loadedFunds,weights,{date:options.durationDate,cutoff:options.signalCutoff}),rateShare:weighted('rate_share'),leverage:weighted('leverage')},performance,strengths,concerns,checks,...candidateResult,
  summary:{fundCount:holdings.length,strengths:strengths.length,concerns:concerns.length,checks:checks.length,text:'当前持仓的历史模拟与结构分析；不是调仓回测或新增健康评分。'},
  method:{weights:'重复产品合并输入权重，正权重归一化至100%；未提供权重时产品等权。',history:performance.basis,
   risk:'收益按真实日期CAGR，样本周波动×√52，夏普为超额周收益均值／样本标准差×√52，无风险收益采用滞后1年期国债，至少13周；组合与基准同区间同频。',
   candidates:'按所选改善目标固定条件：同类且当前可投；评级目标R至少+2、总波动不升、同区间超额更高；波动目标总波动严格更低、R与同区间超额不低；可投目标为未通过或待核持仓寻找可投且已有可比维度不劣者。仅在已加载候选中评估，非全库最优证明。'}};
}
export function buildReplacementComparison(loadedFunds,weights,targetId,replacementFund,universe,options={}){
 const original=normalizeHoldings(loadedFunds,weights);if(!original.some(h=>h.fund.id===targetId))throw Error('被替换基金不在当前持仓');
 const newFunds=original.map(h=>h.fund.id===targetId?replacementFund:h.fund),sameWeights=original.map(h=>h.weight),window=windowKey(options.window||'1y');
 const beforeTrial=portfolioHistory(original,window,options),afterHoldings=normalizeHoldings(newFunds,sameWeights),afterTrial=portfolioHistory(afterHoldings,window,options);
 const afterDates=new Map(afterTrial.path.map(p=>[p.week,p.date])),common=beforeTrial.path.filter(p=>afterDates.get(p.week)===p.date);
 if(common.length<2)return {status:'insufficient',before:null,after:null,reason:'替换前后没有至少两个共同真实端点，不能比较改善。'};
 const paired={...options,startWeek:common[0].week,endWeek:common.at(-1).week};
 const before=portfolioHistory(original,window,paired),after=portfolioHistory(afterHoldings,window,paired);
 if(before.start!==after.start||before.end!==after.end||before.n!==after.n||before.path.some((p,i)=>p.week!==after.path[i]?.week||p.date!==after.path[i]?.date))return {status:'insufficient',before,after,reason:'替换前后并非逐点同一真实日期，不给改善结论。'};
 return {status:'paired',before,after,start:before.start,end:before.end,n:before.n,targetId,replacementId:replacementFund.id,
  changes:before.metrics.map((m,i)=>({key:m.key,label:m.label,unit:m.unit,direction:m.direction,before:m.value,after:after.metrics[i].value,difference:finite(m.value)&&finite(after.metrics[i].value)?after.metrics[i].value-m.value:null})),
  method:'替换目标初始权重完整转给候选；若候选已持有则合并。前后都在共同真实端点重新按原目标权重初始化，不借较长区间制造优势。'};
}
