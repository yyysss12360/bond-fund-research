const ink='#18283c',muted='#536980',blue='#2152d2',subtle='#e4ebf2',teal='#15756c';
const v=(n,places=2)=>Number.isFinite(n)?n.toFixed(places):'—';
const pct=n=>Number.isFinite(n)?v(n*100)+'%':'—';
const pos=n=>Number.isFinite(n)?'P'+v(n*100,1):'—';
const text=(str,size=9,color=ink,bold=false)=>({text:String(str??'—'),fontSize:size,color,bold});
const label=s=>({...text(s,12,ink,true),margin:[0,5,0,5]});
const fixed=s=>({...text(s,7.6,muted),margin:[0,3,0,3]});
const panel=(title,content)=>({stack:[label(title),...content]});
const columns=(a,b,ratio=['*','*'])=>({columns:[{width:ratio[0],stack:[a]},{width:ratio[1],stack:[b]}],columnGap:15,margin:[0,3,0,3]});
export function grid(head,rows,widths,size=8.2){
 const values=rows.length?rows:[head.map((_,i)=>i===0?'暂无披露':'—')];
 return {table:{headerRows:1,widths:widths||head.map(()=>'*'),body:[
   head.map(s=>text(s,size-0.2,muted,true)),...values.map(r=>r.map((s,i)=>typeof s==='object'&&s!==null?s:text(s,size,i===0?ink:'#2e4258')))]},
  layout:{fillColor:i=>i===0?'#eaf0f7':i%2===0?'#f6f8fb':'#ffffff',vLineWidth:()=>0,hLineWidth:()=>0,paddingLeft:()=>5,paddingRight:()=>4,paddingTop:()=>2,paddingBottom:()=>2}};
}
export function tiles(items){
 return {columns:items.map(([title,val,note,tint='#eff4fc',color=blue,trend])=>({width:'*',table:{widths:['*'],body:[[{fillColor:tint,stack:[text(title,8.2,muted),{...text(val,19,color,true),margin:[0,0,0,0]},text(note,7.6,muted),...(trend?[trend]:[])]}]]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>9,paddingRight:()=>7,paddingTop:()=>5,paddingBottom:()=>6}})),columnGap:7,margin:[0,5,0,5]};
}
function scoreStrip(history,key,color){
 const first=Date.parse(history[0]?.signal_date),last=Date.parse(history.at(-1)?.signal_date);
 if(!Number.isFinite(first)||first===last)return null;
 let d='',pen=false;
 for(const s of history){if(!Number.isFinite(s[key])){pen=false;continue;}const x=2+150*(Date.parse(s.signal_date)-first)/(last-first),y=14-12*s[key]/100;
 d+=(pen?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)+' ';pen=true;}
 return d?{svg:'<svg xmlns="http://www.w3.org/2000/svg" width="155" height="16"><path d="M2 14H152" stroke="#d9e1e9"/><path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="1.4"/></svg>',width:148,margin:[0,2,0,0]}:null;
}
function heading(name,meta,section,pageBreak){
 return {pageBreak,columns:[{width:'*',stack:[text(name,21,ink,true),{...text(meta,9,muted),margin:[0,3,0,1]}]},{width:151,stack:[{...text('基金简报',12,blue,true),alignment:'right'},{...text(section,9,muted),alignment:'right',margin:[0,4,0,0]}]}],margin:[0,0,0,2]};
}
function rankLine(stat){
 if(!stat)return text('—',8,muted);
 const x=3+54*stat.position;
 return {columns:[{width:61,svg:'<svg width="61" height="12" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="5" width="54" height="3" rx="1.5" fill="#dce5f2"/><circle cx="'+x.toFixed(2)+'" cy="6.5" r="3.4" fill="#2152d2"/></svg>'},text(pos(stat.position),8.2,blue,true)],columnGap:2};
}
function allocationBar(n){
 if(!Number.isFinite(n))return text('—',8);
 const w=Math.max(0,Math.min(1,n))*48;
 return {columns:[{width:53,svg:'<svg width="53" height="11" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="4" width="48" height="4" rx="2" fill="#e0e9f2"/><rect x="0" y="4" width="'+w.toFixed(2)+'" height="4" rx="2" fill="#507cae"/></svg>'},text(pct(n),8)]};
}
export function wealthChart(rows,width,dd=false){
 const normalized=rows.map(r=>r.slice());if(dd){const peaks=[1,1];for(const r of normalized)for(let k=1;k<=2;k++){if(Number.isFinite(r[k])){const wealth=1+r[k];peaks[k-1]=Math.max(peaks[k-1],wealth);r[k]=wealth/peaks[k-1]-1;}}}
 const all=normalized.flatMap(r=>r.slice(1,3)).filter(Number.isFinite);
 if(rows.length<2||!all.length)return fixed('所选区间缺少共同净值。');
 const floor=Math.min(0,...all),ceil=Math.max(0,...all),span=ceil-floor||.001;
 const h=dd?54:84,l=38,r=width-7,t=6,b=h-15;
 const start=Date.parse(rows[0][0]),end=Date.parse(rows.at(-1)[0]);
 const x=i=>l+(r-l)*(Date.parse(rows[i][0])-start)/(end-start||1),y=a=>t+(b-t)*(ceil-a)/span;
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+h+'">';
 for(let j=0;j<(dd?2:3);j++){const value=floor+span*j/(dd?1:2);svg+='<path d="M'+l+' '+y(value)+'H'+r+'" stroke="#dfe6ed" fill="none"/><text x="0" y="'+(y(value)+3)+'" fill="#526779" font-size="7">'+v(100*value,2)+'%</text>';}
 for(let k=1;k<=2;k++){
  let d='',active=false;normalized.forEach((row,i)=>{if(!Number.isFinite(row[k])){active=false;return;}d+=(active?'L':'M')+x(i).toFixed(2)+' '+y(row[k]).toFixed(2)+' ';active=true;});
  if(d)svg+='<path d="'+d+'" stroke="'+(dd?(k===1?'#ab5874':'#909aa7'):(k===1?blue:'#b8834e'))+'" stroke-width="'+(k===1?1.7:1.2)+'" '+(dd&&k===2?'stroke-dasharray="3 2"':'')+' fill="none"/>';
 }
 svg+='<text x="'+l+'" y="'+(h-2)+'" fill="#647486" font-size="7">'+rows[0][0]+'</text><text x="'+(r-42)+'" y="'+(h-2)+'" fill="#647486" font-size="7">'+rows.at(-1)[0]+'</text></svg>';
 return {svg,width};
}
export function briefPages(doc){
 const b=doc.brief,{profile:f,year,episode}=b,sec=title=>doc.sections.find(s=>s.title===title)?.rows||[];
 const metrics=year.metrics,rankNote=m=>m.stat?'同类 '+m.stat.rank+' / '+m.stat.n+'　'+pos(m.stat.position):'完整同类窗口不足';
 const returns=sec('区间累计收益'), period=sec('收益与风险'), portfolio=sec('券种配置'),dur=sec('久期'),managers=sec('基金经理'),scores=sec('评分与排名')[0];
 const major=['ret','mdd','vol','down','sharpe','calmar'];
 const format=(m,n)=>m.unit==='%'?pct(n):v(n);
 const riskGrid=grid(['指标','本基金','同类中位','优势分位'],major.map(k=>{const m=metrics[k];return [m.name,format(m,m.value),format(m,m.stat?.median),rankLine(m.stat)];}),[59,46,54,'*'],8);
 const stages=b.periods.map(x=>{const a=x.metrics.ret,dd=x.metrics.mdd;return [x.label,x.complete?(x.start+' 至 '+x.end):'完整窗口不足',pct(a.value),a.stat?a.stat.rank+' / '+a.stat.n:'—',pos(a.stat?.position),pct(dd.value),dd.stat?dd.stat.rank+' / '+dd.stat.n:'—',pos(dd.stat?.position)];});
 const meta=[f.code,f.type,...(f.type==='一级债基'?[]:[f.style]),f.operation].filter(Boolean).join('  ·  ');
 const near='净值 '+(f.navDate||'—');
 const showDate=(d)=>d||'—';
 const week=b.weekly;
 const overview={margin:[0,8,0,2],table:{widths:['*'],body:[[{fillColor:'#f0f4f8',stack:[text((f.company||'管理人待披露')+'　 ·　成立 '+showDate(f.established)+'　 ·　规模 '+v(f.size)+' 亿元',9,ink,true),text('年费率　管理 '+pct(b.fees[0])+'　 /　托管 '+pct(b.fees[1])+'　 /　销售服务 '+pct(b.fees[2]),8,muted)]}]]},layout:'noBorders'};
 const holder=sec('持有体验 · 近三年周净值');
 const duration=dur.map(r=>[r[0],v(r[1])+' 年',showDate(r[2])]);
 const top=b.top.map(r=>[r.symbol||r.order_book_id,pct(r.weight),Number.isFinite(r.market_value)?v(r.market_value/1e4,0):'—']);
 const annual=b.annual.slice().reverse().map(r=>[r[0]+(r[1]==='部分年度'?'（部分）':''),r[2]+' 至 '+r[3],pct(r[4]),pct(r[5]),pct(r[6]),pct(r[7])]);
 const pp=period[0]||[],ppb=period[1]||[];
 const p2header=heading(f.name,meta+'　｜　规模报告期 '+showDate(f.sizeDate),'持有体验与持仓','before');
 return [
  heading(f.name,meta+'　｜　'+near+'　评分 '+showDate(f.scoreDate),'业绩与同类位置'),
  tiles([['近1年累计收益',pct(metrics.ret.value),rankNote(metrics.ret)],['近1年最大回撤',pct(metrics.mdd.value),rankNote(metrics.mdd),'#f9f0f1','#98516a'],['近1年夏普比率',v(metrics.sharpe.value),rankNote(metrics.sharpe),'#edf6f3',teal],['近1年超额周胜率',pct(week?.value),(week?.wins??'—')+' / '+(week?.n??'—')+' 个可比周','#f3f4f8','#475c81']]),
  columns(panel('区间收益与回撤',[fixed('累计收益　基金（蓝） / 同类平均（棕）'),wealthChart(returns,420),fixed('回撤　基金（玫红） / 同类平均（灰色虚线）'),wealthChart(returns,420,true)]),panel('基础指标的同类位置',[fixed('近1年 · '+b.groupLabel+' · 优势分位越高，表现越优'),riskGrid,fixed('回撤和波动从低到高排序。P90 表示位于同类优势分布第 90 百分位。'),text('区间收益 '+pct(pp[1])+'　同类 '+pct(ppb[1]),9,ink,true),fixed('最大回撤 '+pct(episode.loss)+'　前高 '+showDate(episode.peak)+'　谷底 '+showDate(episode.trough)+'　'+(episode.recovery?'修复 '+episode.recovery:episode.loss>0?'区间末尚未修复':''))]),[430,'*']),
  panel('阶段业绩与同类排名',[grid(['期限','实际区间','累计收益','收益名次 / 样本','收益分位','最大回撤','回撤控制名次 / 样本','回撤控制分位'],stages,[53,118,65,87,65,66,105,'*'],8.2),fixed('比较池 '+b.groupLabel+' · 每个产品取一个代表份额，采用起止日、有效周数一致的完整窗口。')]),
  overview,
  p2header,
  tiles([['综合评分 R',v(scores?.[2],1),scores?.[1]+' 级 · '+(scores?.[5]||'同类排名待更新'),'#eff4fc',blue,scoreStrip(b.scoreRecords,'R',blue)],['收益评分 P',v(scores?.[3],1),'超额幅度与周度领先频率','#eff4fc','#294a88',scoreStrip(b.scoreRecords,'P','#4271a0')],['风险评分 Q',v(scores?.[4],1),'高分代表历史波动较低','#edf6f3',teal,scoreStrip(b.scoreRecords,'Q_B',teal)],['最新净资产',v(f.size)+' 亿',showDate(f.sizeDate),'#f3f4f8','#475c81']]),
  columns(panel('滚动持有体验',[grid(['持有期','盈利比例','跑赢同类','收益中位','收益 P10','最深回撤','修复天数'],holder.map(r=>[r[0],pct(r[1]),pct(r[2]),pct(r[3]),pct(r[4]),pct(r[5]),v(r[6],0)]),undefined,7.8),fixed('有效窗口 '+holder.map(r=>String(r[7]).split('/').at(-1).trim()).join(' / ')+' 个；修复天数为已修复窗口从谷底重返前高的中位数。')]),
    panel('分年度收益',[grid(['年度','基金','同类平均','相对超额','最大回撤'],annual.map(r=>[r[0],...r.slice(2)]),[62,'*','*','*','*'],7.8)])),
  columns(panel('久期与资产配置',[grid(['久期口径','年','观测日'],duration,undefined,8),fixed('资产杠杆 '+v(f.leverage)+' 倍　利率债占比 '+pct(f.rateShare)+'　前五大债券 / 债券总额 '+pct(b.concentration?.value)),grid(['券种','占债券市值','占净资产'],portfolio.slice().sort((a,b)=>(b[2]??-1)-(a[2]??-1)).slice(0,5).map(r=>[r[1],allocationBar(r[2]),pct(r[3])]),[106,'*','*'],7.8)]),
    panel('前五大债券',[grid(['债券','占净资产','市值 / 万元'],top,[119,'*','*'],8),fixed('持仓报告期 '+showDate(b.reportDate)),label('基金经理'),grid(['经理','任职开始','任职状态 / 离任日','任职年化'],managers.slice().sort((a,b)=>String(b[1]).localeCompare(String(a[1]))).slice(0,3).map(r=>[r[0],r[1],r[2],pct(r[3])]),[48,'*','*',54],7.8)])),
  fixed('评分走势取最近一年。持仓按最近披露报告期列示。机构持有占比 '+(Number.isFinite(b.holder.institution)?v(b.holder.institution)+'%':'—')+'（'+showDate(b.holder.asOf)+'）　'+(Number.isFinite(f.holding)?'最短持有期 '+v(f.holding,0)+' 个月':'')+(f.nextOpen?'　下次开放日 '+f.nextOpen:''))
 ];
}
