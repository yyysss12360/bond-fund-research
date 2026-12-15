import {downloadReport} from './report-download.mjs';
import {pathStats,portfolioHistory} from './diagnostic-data.js';
import {contributionRows,mostCorrelatedPairs} from './holding-analysis.mjs';
import {managerTenureMetrics} from './manager-metrics.js';
import {briefFacts} from './fund-facts.mjs';
import {projectRating} from './ratings.js';
import {experienceRows,experienceHeader,contributionHeader,contributionData} from './tracking-display.mjs';
import {scoreChange,scoreTracking} from './portfolio-score-tracking.mjs';
export const reportButtons=title=>'<div class="track-export"><strong>'+title+'</strong><button type="button" data-report="pdf">导出 PDF</button><button type="button" data-report="xlsx">导出 Excel</button><small role="status"></small></div>';
const percentCols=(...cols)=>Object.fromEntries(cols.map(i=>[i,'%']));
export {selectedChartRange} from './time-navigator.js';
export function fundBrief(f,key,labels,range,universe) {
  let p=f.comparison?.performance?.[key]||{}, peer=f.type==='一级债基'?p.market:p.peer;
  if(range){
    const sample=(f.nav||[]).filter(r=>r[2]>=range[0]&&r[2]<=range[1]&&r[1]>0);
    const path=sample.length>1?portfolioHistory([{fund:f,weight:1}],key,{startWeek:sample[0][0],endWeek:sample.at(-1)[0]}):null;
    p={fund:{...path?.rawMetrics,start:path?.start,end:path?.end,start_week:path?.startWeek,end_week:path?.endWeek}};
    peer=path?.benchmarkMetrics;
  }
  const ranks=Object.values(f.display_ranks||{}).filter(r=>r?.label&&r?.count);
  const series=(f.comparison?.points||[]).filter(row=>row[0]>=p.fund?.start_week&&row[0]<=p.fund?.end_week);
  const bench=f.type==='一级债基'?3:2, a=series[0];
  const durationRows=[['高频估计',f.duration,f.duration_date],['公告久期',f.announcement_duration,f.announcement_date],['重仓券久期',f.holdings_duration,f.holdings_date]];
  const bonds=f.detail_v3?.bond_structure||[], last=bonds.map(x=>x.date).sort().at(-1);
  const brief=briefFacts(f,universe||[f],p.fund?.start,p.fund?.end);
  return {brief,title:'基金简报 · '+f.name,subtitle:f.code+' · '+f.type+' · '+(f.style||'')+'　净值 '+(f.nav_date||'—')+'　评分 '+(f.score_date||'—')+'　业绩区间 '+(p.fund?.start||'—')+' 至 '+(p.fund?.end||'—'), sections:[
    {title:'评分与排名',head:['基金','评级','综合 R','收益 P','风险 Q','同类排名'],rows:[[f.name,projectRating(f.R),f.R,f.P,f.Q,ranks.map(r=>r.label+' '+r.rank+'/'+r.count).join('、')||null]]},
    {title:'收益与风险',head:['对象','累计收益','年化收益','最大回撤','年化波动','夏普'],rows:[[f.name,p.fund],['同类平均',peer]].map(([n,s])=>[n,s?.ret,s?.annual,s?.mdd,s?.vol,s?.sharpe]),formats:percentCols(1,2,3,4)},
    {title:'区间累计收益',head:['净值日','基金','同类平均'],rows:(()=>{const date=new Map((f.nav||[]).map(r=>[r[0],r[2]]));return series.filter(r=>date.get(r[0])).map(r=>[date.get(r[0]),r[1]>0&&a?.[1]>0?r[1]/a[1]-1:null,r[bench]>0&&a?.[bench]>0?r[bench]/a[bench]-1:null]);})(),formats:percentCols(1,2),chart:true},
    {title:'持有体验 · 近三年周净值',head:experienceHeader.slice(1),rows:experienceRows([f]).map(r=>r.slice(1)),formats:percentCols(1,2,3,4,5)},
    {title:'基金经理',head:['经理','任职起点','离任日','任职年化收益'],rows:(f.detail_v3?.managers||[]).map(m=>[m.name,m.start_date,m.end_date||(m.is_current?'在任':null),managerTenureMetrics(m).annual]),formats:percentCols(3)},
    {title:'久期',head:['指标','久期（年）','日期'],rows:durationRows},
    {title:'券种配置',head:['报告期','券种','占债券市值','占净资产','市值（万元）'],rows:bonds.filter(b=>b.date===last).map(b=>[b.date,(b.bond_type==='policy_financial_bonds'?'其中：':'')+(labels[b.bond_type]||b.bond_type),b.weight_bond_mv,b.weight_nv,Number.isFinite(b.market_value)?b.market_value/1e4:null]),formats:percentCols(2,3)}, ...brief.sections
  ]};
}
export function portfolioInterval(rows,p,range) {
  if(range){
    const data=p.path.filter(r=>r.date>=range[0]&&r.date<=range[1]);
    if(data.length<2)throw Error('图示区间至少需要两个共同净值端点。');
    const first=data[0], original=p.path[0];
    const maps=rows.map(r=>new Map(r.fund.nav.map(a=>[a[0],a])));
    const startWeights=rows.map((r,i)=>({...r,weight:r.weight*maps[i].get(first.week)[1]/maps[i].get(original.week)[1]/first.value}));
    const segment=data.map(r=>({rows:maps.map(m=>m.get(r.week))}));
    const path=data.map(r=>({...r,value:r.value/first.value,benchmark:r.benchmark/first.benchmark}));
    const rawMetrics=pathStats(path),benchmarkMetrics=pathStats(path,'benchmark'),n=path.length-1;
    const wins=path.slice(1).filter((v,i)=>v.value/path[i].value>v.benchmark/path[i].benchmark).length;
    rawMetrics.excessWin=wins/n;
    const metrics=p.metrics.map(m=>{const value=rawMetrics[m.key],benchmark=benchmarkMetrics[m.key]??null;
      return {...m,value,benchmark,difference:Number.isFinite(value)&&Number.isFinite(benchmark)?value-benchmark:null};});
    return {...p,start:first.date,end:data.at(-1).date,path,metrics,wins,n,comparableWeeks:n,fullWindow:false,rawMetrics,benchmarkMetrics,contributions:contributionRows(startWeights,segment,path)};
  }
  return p;
}
export function portfolioReport(rows,model,name,journal,range) {
  const p=portfolioInterval(rows,model.performance,range);
  const h=scoreTracking(rows,'1y'),exp=model.exposures.duration;
  return {portfolio:true,title:'组合跟踪报告 · '+(name||'我的组合'),subtitle:(range?'图示区间':model.windowLabel)+' · '+(p.start||'—')+' 至 '+(p.end||'—')+'　持仓 '+rows.length+' 只　评分 '+(h.dates.at(-1)||'—'),sections:[
    {title:'当前持仓',head:['基金','代码','目标权重','综合 R','收益 P','风险 Q','综合评级'],rows:model.funds.map(f=>[f.name,f.code,f.weight,f.R,f.P,f.Q,f.rating]),formats:percentCols(2)},
    {title:'组合评分变化',head:['指标','最新分数','较上期','评分日'],rows:['R','P','Q'].map(k=>[k,h.series[k].at(-1)?.[1],scoreChange(h.series[k]),h.dates.at(-1)])},
    {title:'组合久期',head:['日期','同日高频久期（年）','权重覆盖','有效持仓'],rows:[[exp.date,exp.value,exp.coveredWeight,exp.knownProducts+' / '+exp.totalProducts]],formats:percentCols(2)},
    {title:'当前持仓历史表现',head:['对象','累计收益','年化收益','波动','回撤','夏普'],rows:[['组合',p.rawMetrics],['同类基准',p.benchmarkMetrics]].map(([n,m])=>[n,m?.ret,m?.annual,m?.vol,m?.mdd,m?.sharpe]),formats:percentCols(1,2,3,4)},
    {title:'区间累计收益',head:['净值日','组合','同类基准'],rows:p.path.map(r=>[r.date,r.value-1,r.benchmark-1]),formats:percentCols(1,2),chart:true},
    {title:'收益与波动贡献',head:contributionHeader,rows:contributionData(p),formats:percentCols(2,3,4,5)},
    {title:'持仓间周收益相关性',head:['基金一','基金二','相关系数','共同周数'],rows:mostCorrelatedPairs(rows,p.path)},...journal]};
}
export function bindReports(host,make) {
  host.querySelectorAll('[data-report]').forEach(button=>button.onclick=async()=>{
    const box=button.closest('.track-export'), status=box.querySelector('small'),fmt=button.dataset.report;
    box.querySelectorAll('button').forEach(b=>b.disabled=true);
    status.textContent='正在生成…';
    try{
      const doc=await make();
      await downloadReport(doc,fmt);status.textContent='已生成';
    }catch(e){status.textContent=e.message;}
    finally{box.querySelectorAll('button').forEach(b=>b.disabled=false);}
  });
}
