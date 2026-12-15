import {observations,quantile} from './holding-analysis.mjs';
const periods=[['3m','近3个月'],['6m','近6个月'],['1y','近1年'],['3y','近3年'],['5y','近5年']];
const definitions=[
 ['ret','累计收益',1,'%'],['annual','年化收益',1,'%'],['mdd','最大回撤',-1,'%'],
 ['vol','年化波动',-1,'%'],['down','下行波动',-1,'%'],['sharpe','夏普比率',1,''],['calmar','卡玛比率',1,'']
];
const valid=Number.isFinite;
const group=f=>f.type==='一级债基'?'一级债基':(['短债','中长期纯债'].includes(f.type)&&['利率型','信用型'].includes(f.style)?'纯债'+f.style:null);
const amort=f=>Number(f.amortized)===1;
const qualified=m=>m?.full_window===true&&m.has_gaps===false&&m.start&&m.end;
export function relativeStanding(value,values,direction){
  if(!valid(value)||values.length<2)return null;
  const better=values.filter(v=>direction*v>direction*value).length;
  const equal=values.filter(v=>v===value).length;
  if(!equal)return null;
  const rank=1+better,position=1-(better+(equal-1)/2)/(values.length-1);
  return {rank,n:values.length,position,median:quantile(values,.5),p25:quantile(values,.25),p75:quantile(values,.75)};
}
export function peerFacts(f,universe){
  const g=group(f), same=g?[...new Map(universe.filter(x=>group(x)===g&&amort(x)===amort(f)).map(x=>[x.id,x])).values()]:[];
  return periods.map(([key,label])=>{
    const m=f.metrics?.[key],complete=!!qualified(m);
    const peers=complete?same.map(x=>x.metrics?.[key]).filter(p=>qualified(p)&&p.start===m.start&&p.end===m.end&&p.n===m.n):[];
    const metrics=Object.fromEntries(definitions.map(([k,name,dir,unit])=>{
      const values=peers.map(p=>p[k]).filter(valid),value=complete?m[k]:null;
      return [k,{name,unit,value,stat:relativeStanding(value,values,dir)}];
    }));
    return {key,label,start:m?.start,end:m?.end,complete,metrics,n:m?.n};
  });
}
export function worstEpisode(f,start,end){
  const rows=observations(f).filter(x=>x.date>=start&&x.date<=end);
  if(rows.length<2||rows.some((x,i)=>i&&x.index!==rows[i-1].index+1))return {};
  let high=0,from=0,low=0,loss=0;
  rows.forEach((x,i)=>{
    if(x.nav>=rows[high].nav)high=i;
    const d=1-x.nav/rows[high].nav;
    if(d>loss){loss=d;from=high;low=i;}
  });
  if(!loss)return {loss:0};
  const recovered=rows.slice(low+1).find(x=>x.nav>=rows[from].nav);
  return {loss,peak:rows[from].date,trough:rows[low].date,recovery:recovered?.date,days:recovered?(Date.parse(recovered.date)-Date.parse(rows[low].date))/86400000:null};
}
function yearly(f){
  const obs=observations(f), years=[...new Set(obs.map(x=>x.date.slice(0,4)))].slice(-5);
  return years.map(y=>{
    const inYear=obs.filter(x=>x.date.startsWith(y)),base=obs.filter(x=>x.date<y+'-01-01').at(-1);
    const prior=base&&(Date.parse(y+'-01-01')-Date.parse(base.date))/86400000<=7?base:null;
    const a=prior||inYear[0],b=inYear.at(-1);
    const ret=b.index>a.index?b.nav/a.nav-1:null;
    const peer=valid(ret)&&a.peer>0&&b.peer>0&&a.comparison>0&&Math.abs(b.comparison/a.comparison-1-ret)<2e-6?b.peer/a.peer-1:null;
    const newer=obs.some(x=>x.date>y+'-12-31');
    const scope=prior&&newer&&Date.parse(y+'-12-31')-Date.parse(b.date)<=7*86400000?'全年周端点':'部分年度';
    return [y,scope,a.date,b.date,ret,peer,valid(peer)?(1+ret)/(1+peer)-1:null,worstEpisode(f,a.date,b.date).loss];
  });
}
const format=(indexes)=>Object.fromEntries(indexes.map(i=>[i,'%']));
export function briefFacts(f,universe,start,end){
  const periods=peerFacts(f,universe), year=periods.find(p=>p.key==='1y');
  const groupLabel=(group(f)||'未归组')+(amort(f)?' · 已知摊余成本':'');
  const basis='同类按当前持仓风格划分纯债利率型、纯债信用型，一级债基整体比较。产品去重，已知摊余成本单列。分位采用起止日、有效周数一致的完整连续窗口；收益越高、回撤及波动越低，优势分位越高。并列取中间分位，名次并列。';
  const detail=[];
  for(const p of periods)for(const [k,m] of Object.entries(p.metrics)){
    detail.push([p.label,p.start,p.end,p.complete?'完整':'窗口不足',m.name,m.unit,m.value,m.stat?.median,m.stat?.p25,m.stat?.p75,m.stat?.rank,m.stat?.n,m.stat?.position]);
  }
  const holdings=f.holdings||[],bondRows=holdings.filter(h=>h.type==='Bond'&&h.date);
  const reportDate=bondRows.map(h=>h.date).sort().at(-1);
  const top=[...new Map(bondRows.filter(h=>h.date===reportDate&&Number.isFinite(h.weight)).sort((a,b)=>b.weight-a.weight).map(h=>[h.order_book_id,h])).values()].sort((a,b)=>b.weight-a.weight).slice(0,5);
  const periodRanks=p=>{const a=p.metrics.ret,b=p.metrics.mdd;return [p.label,p.start,p.end,a.value,a.stat?.rank,a.stat?.n,a.stat?.position,b.value,b.stat?.rank,b.stat?.n,b.stat?.position,p.complete?'完整':'窗口不足'];};
  const fee=[f.management_fee,f.custodian_fee,f.sales_fee];
  const allocation=(f.detail_v3?.allocation||[]).slice().sort((a,b)=>String(a.datetime).localeCompare(String(b.datetime))).at(-1);
  const annual=yearly(f), episode=worstEpisode(f,start,end);
  const tags=f.detail_v3?.tag_evidence||[], concentration=tags.find(r=>r.metric==='top5');
  const week=f.excess_weekly_1y;
  const scoreRecords=(f.scores||[]).filter(s=>s.signal_date<=f.score_date&&(Date.parse(f.score_date)-Date.parse(s.signal_date))/86400000<=365).sort((a,b)=>a.signal_date.localeCompare(b.signal_date));
  const holder={institution:f.institution,asOf:f.institution_date,operation:f.operations?.institution};
  return {groupLabel,basis,periods,year,episode,annual,top,reportDate,allocation,fees:fee,concentration,weekly:week,scoreRecords,holder,
    profile:{name:f.name,code:f.code,type:f.type,style:f.style,company:f.company,manager:f.manager,navDate:f.nav_date,scoreDate:f.score_date,
      size:valid(f.size)?f.size/1e8:null,sizeDate:f.size_date,established:f.establishment_date,operation:f.operation,holding:f.holding,nextOpen:f.next_open,leverage:f.leverage,rateShare:f.rate_share},
    sections:[
      {title:'阶段表现与同类位置',head:['期限','实际起点','实际终点','累计收益','收益名次','收益样本','收益优势分位','最大回撤','回撤控制名次','回撤样本','回撤控制分位','覆盖'],rows:periods.map(periodRanks),formats:format([3,6,7,10])},
      {title:'同类分布明细',head:['期限','起点','终点','窗口','指标','单位','本基金','同类中位','同类P25','同类P75','名次','样本数','优势分位'],rows:detail,formats:format([12]),rowFormats:detail.map(row=>row[5]==='%'?format([6,7,8,9]):{})},
      {title:'分年度周频表现',head:['年度','覆盖','起点','终点','基金收益','同类平均收益','相对同类超额','最大回撤'],rows:annual,formats:format([4,5,6,7])},
      {title:'区间最大回撤过程',head:['起点','终点','回撤幅度','前高日','谷底日','修复日','谷底至修复天数'],rows:[[start,end,episode.loss,episode.peak,episode.trough,episode.recovery||(episode.loss>0?'区间末尚未修复':null),episode.days]],formats:format([2])},
      {title:'产品资料',head:['管理人','成立日','运作方式','规模（亿元）','规模报告期','管理费率','托管费率','销售服务费率','资产杠杆','利率债占比','持有期（月）','下次开放日'],rows:[[f.company,f.establishment_date,f.operation,valid(f.size)?f.size/1e8:null,f.size_date,...fee,f.leverage,f.rate_share,f.holding,f.next_open]],formats:format([5,6,7,9])},
      {title:'重仓债券',head:['债券','债券代码','占净资产','市值（万元）','报告期','公告日'],rows:top.map(b=>[b.symbol,b.order_book_id,b.weight,valid(b.market_value)?b.market_value/1e4:null,b.date,b.release_date]),formats:format([2])},
      {title:'近一年评分记录',head:['评分日','综合 R','收益 P','风险 Q','当期排名'],rows:scoreRecords.map(s=>[s.signal_date,s.R,s.P,s.Q_B,s.R_rank])},
      {title:'周胜率',head:['同类','实际起点','实际终点','跑赢周数','可比周数','超额周胜率'],rows:[[groupLabel,week?.start,week?.end,week?.wins,week?.n,week?.value]],formats:format([5])},
      {title:'比较口径',head:['同类','定义'],rows:[[groupLabel,basis],['分年度表现','相邻年度末的最后可比周净值衔接，首年及未结束年度列实际端点。相对同类超额按基金与基准的财富比计算。']]}
    ]};
}
