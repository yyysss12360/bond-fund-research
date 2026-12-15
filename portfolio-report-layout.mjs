import {grid,tiles,wealthChart} from './fund-brief-layout.mjs';
const num=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
const pct=v=>Number.isFinite(v)?num(v*100)+'%':'—';
const pp=v=>Number.isFinite(v)?num(100*v)+' pp':'—';
const delta=v=>Number.isFinite(v)?(v>0?'+':'')+num(v,1):'—';
const heading=(text,note)=>({stack:[{text,fontSize:13,bold:true,color:'#213c54'},{text:note||'',fontSize:8,color:'#597184'}],margin:[0,8,0,4]});
const small=text=>({text,fontSize:8.2,color:'#536b80',margin:[0,2,0,3]});
const pair=(left,right)=>({columns:[{width:'*',stack:left},{width:'*',stack:right}],columnGap:16});
export function portfolioPages(doc){
 const find=t=>doc.sections.find(s=>s.title===t)?.rows||[];
 const title=doc.title.replace(/^组合跟踪报告 · /,''),perf=find('当前持仓历史表现'),a=perf[0]||[],b=perf[1]||[];
 const track=find('本期变化'),assets=find('当前持仓'),contrib=find('收益与波动贡献'),dur=find('组合久期')[0]||[];
 const scores=find('组合评分变化'),curve=find('区间累计收益'),effect=find('调整效果')[0],impact=find('同日调仓影响'),periods=find('持仓快照分期绩效'),adjust=find('本期调整');
 const summary=(section,pageBreak)=>({pageBreak,columns:[{width:'*',stack:[{text:title,fontSize:21,bold:true,color:'#19354b'},small(doc.subtitle)]},{width:180,stack:[{text:'组合跟踪报告',bold:true,color:'#245d91',alignment:'right',fontSize:13},{...small(section),alignment:'right'}]}]});
 const body=[summary('持仓表现与贡献'),tiles([['组合区间收益',pct(a[1]),'同类基准 '+pct(b[1])],['最大回撤',pct(a[4]),'同类基准 '+pct(b[4])],['年化波动',pct(a[3]),'同类基准 '+pct(b[3])],['同日高频久期',num(dur[1])+' 年',(dur[0]||'—')+' · 覆盖 '+pct(dur[2])]]),
 pair([heading('累计收益','蓝线为当前持仓组合，金线为同类基准'),wealthChart(curve,370)],[heading('组合评分','当前持仓按目标权重加权'),grid(['指标','当前','较上期','评分日'],scores.map(r=>[({R:'综合 R',P:'收益 P',Q:'风险 Q'})[r[0]],num(r[1],1),delta(r[2]),r[3]]),[66,58,58,'*'])]),
 heading('持仓收益与波动贡献','期初资金权重随基金净值漂移；收益贡献按百分点列示，波动贡献按共同周收益协方差分解。'),
 grid(['基金','代码','期初权重','区间收益','收益贡献','波动贡献','与组合相关系数'],contrib.map(r=>[r[0],r[1],pct(r[2]),pct(r[3]),pp(r[4]),pct(r[5]),num(r[6],3)]),['*',60,68,68,68,68,78])];
 body.push(heading('当前持仓与关注记录'),
 grid(['基金','目标权重','综合 R','收益 P','风险 Q','加入日','以来收益','同类超额','期间回撤'],assets.map(r=>{const t=track.find(x=>x[0]===r[0])||[];return [r[0],pct(r[2]),num(r[3],1),num(r[4],1),num(r[5],1),t[1]||'—',pct(t[10]),pct(t[11]),pct(t[12])];}),['*',52,43,43,43,66,55,55,55]));
   if(periods.length)body.push(heading('按历史快照持有的分期绩效'),grid(['生效日','实际起点','实际终点','组合收益','同类收益','组合累计'],periods.map(r=>[...r.slice(0,3),...r.slice(3).map(pct)])));
 body.push(summary('持仓跟踪与调整','before'));
 if(effect){
   body.push(heading('所选调仓的后续表现',effect[0]&&effect[1]?effect[0]+' 至 '+effect[1]:effect[7]),
     tiles([['调整后收益',pct(effect[2]),'快照目标持仓'],['延续原持仓',pct(effect[3]),'调仓前权重随净值漂移'],['调仓收益差',pp(effect[4]),'同区间比较']]));
   if(impact.length)body.push(heading('调仓当日的评分与久期'),grid(['指标','调整前','调整后','权重调整影响','观测日'],impact.map(r=>[r[0],num(r[1]),num(r[2]),num(r[3]),r[4]])));
   const traded=adjust.filter(r=>r[1]!=='持平');
   if(traded.length)body.push(heading('持仓调整'),grid(['基金','调整','前次目标权重','本次目标权重','随后收益'],traded.map(r=>[r[0],r[1],pct(r[2]),pct(r[3]),pct(r[4])]),['*',55,90,90,90]));

 }else body.push(heading('持仓调整'),small('该组合尚无已保存快照。'));
 const annotated=track.filter(t=>t[16]||t[17]);
 if(annotated.length)body.push(heading('关注记录'),grid(['基金','关注原因','观察结论'],annotated.map(t=>[t[0],t[16]||'—',t[17]||'—']),[180,'*','*']));
 return body;
}
