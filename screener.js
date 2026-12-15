import {isQuote,renderQuoteCell,lookup,refreshQuotes,updateQuoteBar} from './quotes.js';
import {saveLocal} from './resources.js';
import {trackingChips,trackingKeys,trackingFilterHint} from './recent-tracking.js';
import {matchesFund} from './fund-match.js';
import {mountSelectionHistory} from './selection-history.js';
import {durationDefinitionText} from './duration-definitions.js';
import {bindFundSearch} from './fund-search.js';
import {renderPagination} from './pagination.js';
import {tagHintAttributes} from './tag-hints.js';
import {projectGrade as grade,projectRating as rating,GRADE_RULE_TEXT,gradeDescription,scoreDisplay} from './ratings.js';
// Product filters never alter published scores or peer labels.
const $=s=>document.querySelector(s),esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,n=2)=>v==null||!Number.isFinite(+v)?'—':(+v).toFixed(n),pct=v=>v==null?'—':num(v*100)+'%';
const PAGE_SIZE=40;
let searchUI, historyCleanup,admissionCache=new WeakMap();
let ctx,page=0,filtered=[],state={q:'',groups:{type:['中长期纯债','短债']},basis:'duration',sorts:[]},moreOpen=false,view='评价总览',policy;
try{policy=JSON.parse(localStorage.getItem('bond-invest-policy-v1'))}catch{}
if(typeof policy!=='object'||Array.isArray(policy))policy=null;
policy??={name:'我的可投标准',size:1,age:1,single:50,institutionMax:null,fee:null,open:false,redeem:false,amount:null};
if(policy.institutionMax===undefined)policy.institutionMax=policy.institutionMin??null;if('institutionMin' in policy){delete policy.institutionMin;try{localStorage.setItem('bond-invest-policy-v1',JSON.stringify(policy))}catch{}}
const tagGroups=[{label:'收益',tags:['长期绩优','近期绩优']},{label:'回撤防御',tags:['回撤控制','短期防御','长期防御']},{label:'久期',tags:['短久期','中长久期']},{label:'集中度',tags:['低持债集中度','高持债集中度']}];
// Only the nine adopted descriptive labels are formal; candidates stay outside this list.
export function orderedTags(tags=[]){const present=Array.isArray(tags)?tags:[];return tagGroups.flatMap(g=>g.tags.filter(t=>present.includes(t)))}
const tagRules={'长期绩优':'近5年复权净值累计收益同类前20%。','近期绩优':'近3个月复权净值累计收益同类前20%。','回撤控制':'近3年周频最大回撤（损失幅度）同类最低20%。','短期防御':'近3个月周频、零阈值绝对下行波动同类最低20%。','长期防御':'近3年周频、零阈值绝对下行波动同类最低20%。','短久期':'最新高频估计久期≤3年，按绝对久期划分。','中长久期':'最新高频估计久期>3年，按绝对久期划分。','低持债集中度':'前五大债券市值／同报告期不含ABS债券总额，同类最低20%；不等同发行人集中度。','高持债集中度':'前五大债券市值／同报告期不含ABS债券总额，同类最高20%；不等同发行人集中度。'};
export function tagDescription(tag,f){if(['短久期','中长久期'].includes(tag))return tagRules[tag]+' 久期缺失不授予标签。'+(f?' '+durationNote(f):'');const scope=f?.tag_peer_group?'本基金比较组：'+f.tag_peer_group+'。':'纯债（中长期纯债＋短债）按利率型、信用型分别排名；一级债基独立整体排名。';return tagRules[tag]?tagRules[tag]+' '+scope+' 相关份额去重确定门槛，边界并列保留，数据不足不授予标签，已知摊余成本单列。':''}
const tagHint=(tag,f)=>tagHintAttributes(tag,tagDescription(tag,f),f);
const monthFields={ret1m:'ret',ann1m:'annual',mdd1m:'mdd'};
const filterHelp={
 ret1m:'近1个月内末次复权净值相对首次复权净值的涨跌幅。按周频观测，区间按显示值划分。',
 ann1m:'近1个月累计收益按首末净值实际相隔天数复利折算为年化收益。区间按显示值划分。',
 mdd1m:'近1个月周频复权净值从前期高点至随后低点的最大跌幅，按正值显示。区间按显示值划分。',
 holding_profit:'近3年逐周选取买入时点，持有6个自然月；期满后7天内首个可用复权净值为终点。盈利比例＝收益大于0的区间数÷有效区间数；未另计申赎费。',anomaly:'近5年（成立不足5年按已有净值），任一相邻交易日的复权净值收益绝对值严格大于10%，即触发核查；恰好10%不触发。收益＝当日复权净值÷前一交易日复权净值−1。只统计两端均有净值的交易日；无可比日收益显示无日频数据。触发后需核查分红复权、一次性收入及净值记录。'};
function dailyCheckHint(f){const d=f.daily_nav_check;return filterHelp.anomaly+(d?` 已检测 ${d.n} / ${d.calendar_n} 个交易日，区间 ${d.start} 至 ${d.end}。`+(d.events?.length?'触发日期：'+d.events.map(e=>e.date+' '+pct(e.return)).join('；')+'。':''):'')}

const defs=[['name','基金产品 / 代表份额','基础'],['R','综合分','评分'],['P','收益分','评分'],['Q','风险分','评分'],['quote_date','净值日期','最新净值'],['quote_unit','单位净值','最新净值'],['quote_acc','累计净值','最新净值'],['quote_daily','日涨跌幅','最新净值'],['ret1m','近1月累计收益','绩效'],['ann1m','近1月年化收益','绩效'],['mdd1m','近1月最大回撤','绩效'],['ann3m','近3月年化收益','绩效'],['ann1y','近1年年化收益','绩效'],['ann3y','近3年年化收益','绩效'],['ann5y','近5年年化收益','绩效'],['excess_win','近1年超额周胜率','绩效'],['holding_profit','持有6个月盈利比例','绩效'],['mdd5y','近5年最大回撤','绩效'],['vol','近1年波动','绩效'],['down','近1年下行波动','绩效'],['sharpe1y','近1年夏普','绩效'],['sharpe','近3年夏普','绩效'],['calmar1y','近1年卡玛','绩效'],['calmar','近3年卡玛','绩效'],['type','产品类型','基础'],['style','持仓风格','基础'],['duration','高频久期 / 年','持仓'],['announcement_duration','公告久期 / 年','持仓'],['holdings_duration','重仓券久期 / 年','持仓'],['holdings_coverage','逐券估值覆盖','持仓'],['rate_share','利率债占比','持仓'],['leverage','资产杠杆','持仓'],['size','规模（亿元）','基础'],['age','成立年限 / 年','基础'],['institution','机构占比','持有人'],['concentration','单一持有人占比','持有人'],['operation','运作方式','交易'],['holding','最短持有 / 月','交易'],['next_open','下一开放日','交易'],['subscribe','申购状态','交易'],['redeem','赎回状态','交易'],['subscribe_lower','购买起点 / 元','交易'],['subscribe_upper','日累计申购限额 / 元','交易'],['operation_date','渠道采集日','日期'],['management_fee','管理费','费用'],['custodian_fee','托管费','费用'],['sales_fee','销售服务费','费用'],['fees','申赎费档位','费用'],['tags','基金标签','标签'],['anomaly','近5年日净值核查','标签'],['manager','基金经理','基础'],['company','基金公司','基础'],['score_date','评分日','日期'],['nav_date','净值日期','日期'],['size_date','规模报告期','日期'],['holder_date','持有人披露期','日期'],['share_count','关联份额数','基础'],['eligible','可投标签','交易']];
const presets={'评价总览':['name','R','P','Q','ann1m','ann3m','ann1y','ann3y','excess_win','holding_profit','mdd5y','vol','down','sharpe','age','size','institution','eligible'],'最新净值':['name','quote_date','quote_unit','quote_acc','quote_daily','ret1m','ann1m','mdd1m','R','P','Q','eligible'],'收益与风险':['name','R','P','Q','ret1m','ann1m','mdd1m','ann3m','ann1y','ann3y','excess_win','mdd5y','vol','down','sharpe','calmar','eligible'],'持仓与久期':['name','style','duration','announcement_duration','holdings_duration','holdings_coverage','rate_share','leverage','size','eligible'],'交易与可投':['name','operation','holding','size','age','institution','concentration','subscribe','redeem','subscribe_lower','subscribe_upper','management_fee','custodian_fee','sales_fee','fees','eligible'],'全部指标':defs.map(d=>d[0])};
let cols=[...presets[view]];const percents=new Set(['quote_daily',...Object.keys(monthFields),'holding_profit','ann3m','ann1y','ann3y','ann5y','mdd5y','vol','down','excess_win','rate_share','holdings_coverage','management_fee','custodian_fee','sales_fee']);
const channelStatus={'开放申购':'open','开放赎回':'open','暂停申购':'suspended','暂停赎回':'suspended','封闭期':'closed','限大额':'limited'};
function val(f,k){if(isQuote(k))return lookup(f.code)?.[k]??null;if(Object.hasOwn(monthFields,k))return f.metrics?.['1m']?.[monthFields[k]];if(k==='holding_profit')return f.holding_experience?.value;if(k==='ann1y'||k==='ann5y')return f.metrics?.[k==='ann1y'?'1y':'5y']?.annual;if(k==='sharpe1y'||k==='calmar1y')return f.metrics?.['1y']?.[k.slice(0,-2)];if(k==='concentration'&&(holderConflict(f)||noHolderGe20(f)))return null;if(k==='holder_date')return noHolderGe20(f)?f.single_holder_evidence.report_date:concentrationDate(f);if(k==='rating')return rating(f.R);if(k==='eligible')return investabilityLabel(eligible(f).status);if(k==='excess_win')return f.excess_weekly_1y?.value;if(['sharpe','calmar'].includes(k))return f.metrics?.['3y']?.[k];if(['vol','down'].includes(k))return f.metrics?.['1y']?.[k];if(k==='subscribe'||k==='redeem')return f.channel?.[k];if(k==='operation_date')return f.channel_date;if(k==='subscribe_lower')return f.channel?.minimum;if(k==='subscribe_upper')return f.channel?.daily_limit;return f[k]}
export const SINGLE_HOLDER_UNDISCLOSED='未披露单一投资者持有基金份额比例达到或超过20%的情况';
export function applyLatestHolderDisclosure(f){
 const e=f.single_holder_evidence||{},latest=e.latest_report_date,reported=e.report_date||f.concentration_date||f.holder_date;
 if(e.status==='stale_disclosure'||(latest&&reported&&reported<latest)){
  f.single_holder_historical_record??={value:f.concentration,date:reported,evidence:{...e}};
  f.concentration=null;f.concentration_date=null;f.holder_date=null;
  f.single_holder_evidence={...e,status:'unknown',report_date:null,max_closing_pct:null,detail:SINGLE_HOLDER_UNDISCLOSED};
 }
 return f;
}
export const concentrationDate=f=>f.concentration_date||f.holder_date;
export const holderConflict=f=>f.single_holder_evidence?.status==='conflict'||(['verified_none_ge20','historical_verified_none_ge20'].includes(f.single_holder_evidence?.status)&&f.single_holder_evidence.report_date===concentrationDate(f)&&f.concentration!=null&&f.concentration>=20);
export const noHolderGe20=f=>['verified_none_ge20','historical_verified_none_ge20'].includes(f.single_holder_evidence?.status)&&!holderConflict(f)&&!!f.single_holder_evidence.report_date&&(f.concentration==null||!concentrationDate(f)||f.single_holder_evidence.report_date>=concentrationDate(f));
function eligible(f){
 let result=admissionCache.get(f);
 if(!result){result=checkAdmission(f);admissionCache.set(f,result)}
 return result;
}
function checkAdmission(f){
 applyLatestHolderDisclosure(f);
 const failed=[],unknown=[],notes=[],checks=[];
 const record=(key,label,status,value,rule,evidence='')=>checks.push({key,label,status,value,rule,evidence});
 const check=(k,label,t,lower,scale=1)=>{if(t==null||t==='')return;const v=val(f,k),bad=v!=null&&(lower?v<t*scale:v>t*scale),date={size:f.size_date,concentration:concentrationDate(f),institution:f.institution_date}[k];if(v==null)unknown.push(label+'未披露');else if(bad)failed.push(label+(lower?'不足':'超过')+t);record(k,label,v==null?'unknown':bad?'fail':'pass',v==null?null:v/scale,(lower?'≥':'≤')+t,date?'报告期 '+date:'')};
 check('size','规模（亿元）',policy.size,true,1e8);check('age','成立年限（年）',policy.age,true);
 if(policy.single!=null&&policy.single!==''){
  if(holderConflict(f)){unknown.push('单一持有人披露存在冲突');record('concentration','单一持有人（%）','unknown',f.concentration,'≤'+policy.single,'同报告期披露存在冲突')}
  else if(noHolderGe20(f)){
   
   record('concentration','单一持有人（%）','pass','低于20%','≤'+policy.single,'完整报告已核实无单一投资者达到20%；报告期 '+f.single_holder_evidence.report_date+(policy.single<20?'；精确值未披露，按当前缺失规则通过':''));
  }else if(f.concentration==null){
   
   record('concentration','单一持有人（%）','pass',SINGLE_HOLDER_UNDISCLOSED,'≤'+policy.single,'');
  }else check('concentration','单一持有人（%）',policy.single,false);
 }
 check('management_fee','管理费（%）',policy.fee,false,.01);
 if(policy.institutionMax!=null&&policy.institutionMax!==''){if(f.institution==null)unknown.push('机构持有占比未披露');else if(f.institution>policy.institutionMax)failed.push('机构持有占比超过'+policy.institutionMax+'%');record('institution','机构持有占比（%）',f.institution==null?'unknown':f.institution>policy.institutionMax?'fail':'pass',f.institution,'≤'+policy.institutionMax,'报告期 '+(f.institution_date||'未披露'))}
 const planned=policy.amount!=null&&policy.amount!=='';
 for(const [enabled,key,label] of [[policy.open||planned,'subscribe','申购'],[policy.redeem,'redeem','赎回']]){
  if(!enabled)continue;
  const value=val(f,key),kind=channelStatus[value];
  const allowed=kind==='open'||(key==='subscribe'&&!policy.open&&kind==='limited');
  if(!kind)unknown.push(label+'状态未披露');else if(!allowed)failed.push(label+'状态为'+value);
  record(key,label+'状态',!kind?'unknown':allowed?'pass':'fail',value,key==='subscribe'&&!policy.open?'可申购':'开放','天天基金销售渠道');
 }
 if(planned){
  const lo=val(f,'subscribe_lower'),hi=val(f,'subscribe_upper');
  if(lo==null||hi==null)unknown.push('购买起点或日累计申购限额未披露');
  if(lo!=null&&policy.amount<lo)failed.push('低于购买起点');
  const over=typeof hi==='number'&&policy.amount>hi;
  if(over)failed.push('超过日累计申购限额');
  record('subscribe_lower','购买起点（元）',lo==null?'unknown':policy.amount<lo?'fail':'pass',lo,'计划金额 '+policy.amount+' ≥ 起点');
  record('subscribe_upper','日累计申购限额（元）',hi==null?'unknown':over?'fail':'pass',hi,'计划金额 '+policy.amount+' ≤ 限额');
 }
 return{status:failed.length?'不通过':unknown.length?'资料不足':'通过',reasons:[...failed,...unknown],notes,checks};
}
const opt=(id,label,test)=>({id,label,test}),exact=(field,values)=>values.map(v=>opt(v,v,f=>val(f,field)===v));
// Shared read-only policy result. Safe before mountScreener, including a direct fund URL.
export function durationNote(f){if(f.duration==null)return '暂无可计算久期';const meta=f.duration_history_meta||{},stale=meta.latest_status&&meta.latest_status!=='已估算';return '估计日 '+(f.duration_date||'未披露')+(stale?'；最近可估计值，最新净值日尚无有效估计':'')+'；基金净值日 '+(f.nav_date||'未披露');}
export const investabilityLabel=value=>({'通过':'可投','不通过':'不可投','资料不足':'待核实'}[typeof value==='string'?value:value?.status]||'待核实');
export function applyDisplayRules(f){
 applyLatestHolderDisclosure(f);
 f.tags=(f.tags||[]).filter(t=>!['短久期','长久期','中长久期'].includes(t));
 const known=f.duration!=null&&Number.isFinite(+f.duration);if(known)f.tags.push(f.duration<=3?'短久期':'中长久期');
 if(f.detail_v3){f.detail_v3.tag_evidence=(f.detail_v3.tag_evidence||[]).filter(t=>!['短久期','长久期','中长久期'].includes(t.tag));for(const tag of ['短久期','中长久期'])f.detail_v3.tag_evidence.push({tag,metric:'duration',value:f.duration,threshold:3,tagged:known?(tag==='短久期'?Number(f.duration<=3):Number(f.duration>3)):null,status:known?'已计算':'无久期数据',metric_date:f.duration_date,peer_products:null,basis:'absolute_duration_3y'});}
 return f;
}
export function getInvestability(f){const result=eligible(f);return {status:result.status,reasons:[...result.reasons],notes:[...result.notes],checks:result.checks.map(check=>({...check})),policyName:policy.name};}
const checkStatus={pass:'通过',fail:'未通过',unknown:'待核实'};
const checkValue=c=>c.value==null?'未披露':typeof c.value==='number'?num(c.value):String(c.value);
export function investabilityHintAttributes(f){
 const r=getInvestability(f),rows=r.checks.map(c=>({label:c.label,value:checkValue(c),rule:c.rule,status:checkStatus[c.status],kind:c.status}));
 const summary=rows.map(c=>`${c.label}：${c.value}；标准 ${c.rule}；${c.status}`).join('。');
 return ` data-tag-hint="${esc(summary||'当前未设置门槛')}" data-tag-title="${esc(investabilityLabel(r.status)+' · 可投标准')}" data-invest-checks="${esc(JSON.stringify(rows))}" data-invest-context="${esc('份额 '+f.code+' · 天天基金')}" aria-label="${esc(investabilityLabel(r.status)+'；'+summary)}"`;
}
function policySummary(){
 const parts=[];
 for(const [key,label,op,unit] of [['size','规模','≥','亿元'],['age','成立年限','≥','年'],['single','单一持有人','≤','%'],['institutionMax','机构占比','≤','%'],['fee','管理费','≤','%']])if(policy[key]!=null&&policy[key]!=='')parts.push(label+op+policy[key]+unit);
 if(policy.open)parts.push('申购开放');if(policy.redeem)parts.push('赎回开放');if(policy.amount!=null&&policy.amount!=='')parts.push('申购金额 '+policy.amount+'元');
 return parts.join(' · ')||'未设置门槛';
}
export function showInvestability(f,{allowEdit=false}={}){
 const r=getInvestability(f),canEdit=allowEdit&&!!ctx&&!!$('.sv3-filters');
 $('#modalbody').innerHTML=`<h2>${esc(f.name)} · ${investabilityLabel(r.status)}</h2><p class="muted">份额 ${esc(f.code)} · 天天基金</p><h3>当前可投标准</h3><div class="invest-check-table"><table><thead><tr><th>指标</th><th>当前值</th><th>具体门槛</th><th>结果</th></tr></thead><tbody>${r.checks.map(c=>`<tr><td>${esc(c.label)}</td><td>${esc(checkValue(c))}</td><td>${esc(c.rule)}</td><td><span class="invest-check-result ${c.status}">${checkStatus[c.status]}</span></td></tr>`).join('')||'<tr><td colspan="4">当前未设置门槛</td></tr>'}</tbody></table></div>${canEdit?'<button id="modal-edit-policy">修改标准</button>':'<p class="muted">标准设置：基金筛选 → 可投标签 → 修改标准</p>'}`;
 if(!$('#modal').open)$('#modal').showModal();if(canEdit)$('#modal-edit-policy').onclick=editPolicy;return r;
}

function bands(key,ranges,scale=1){const field=()=>typeof key==='function'?key():key;return ranges.map(([id,label,lo,hi])=>opt(id,label,f=>{const v=val(f,field());return v!=null&&(lo==null||v>=lo*scale)&&(hi==null||v<hi*scale)})).concat(opt('unknown','无数据',f=>val(f,field())==null))}
const levels=k=>['A1','A2','B1','B2','C1','C2','D1','D2','E1','E2','未评级'].map(g=>opt(g,g==='未评级'?g:g+'级',f=>rating(f[k])===g));
const status=k=>[['open','开放'],['suspended','暂停'],['closed','封闭期'],['limited','限制大额'],['unknown','未披露']].map(([key,label])=>opt(key,label,f=>(channelStatus[val(f,k)]||'unknown')===key));
function monthBands(key,label,limits){
 const options=limits.map(([id,text,lo,hi])=>opt(id,text,f=>{
  const raw=val(f,key); if(!Number.isFinite(raw))return false;
  const percent=Number((raw*100).toFixed(2));
  return (lo==null||percent>=lo)&&(hi==null||percent<hi);
 }));
 options.push(opt('unknown','无数据',f=>!Number.isFinite(val(f,key))));
 return {key,label,options};
}
function groups(){return[
monthBands('ret1m','近1月累计收益',[['loss','<0%',null,0],['low','0–0.2%',0,.2],['medium','0.2–0.5%',.2,.5],['high','≥0.5%',.5,null]]),
monthBands('ann1m','近1月年化收益',[['loss','<0%',null,0],['low','0–2%',0,2],['medium','2–5%',2,5],['high','≥5%',5,null]]),
monthBands('mdd1m','近1月最大回撤',[['small','<0.1%',null,.1],['medium','0.1–0.3%',.1,.3],['high','0.3–0.5%',.3,.5],['large','≥0.5%',.5,null]]),
{key:'recent_tracking',label:'近期风险提示',options:[['recent','近期跑输'],['persistent','持续跑输'],['volatility','下行波动上升'],['drawdown','回撤扩大']].map(([key,label])=>opt(key,label,f=>trackingKeys(f).includes(key)))},
{key:'holding_profit',label:'持有体验',options:bands('holding_profit',[['excellent','盈利比例 ≥99%',.99,null],['high','盈利比例 ≥95%',.95,null],['medium','90%–95%',.9,.95],['lower','<90%',null,.9]])},
{key:'type',label:'产品类型',options:exact('type',['中长期纯债','短债','一级债基'])},
{key:'rating',label:'综合评级',options:levels('R')},
{key:'style',label:'持仓风格',options:exact('style',['利率型','信用型']).concat(opt('unknown','未分类',f=>!['利率型','信用型'].includes(f.style)))},
{key:'duration',label:'久期',extra:'basis',options:[opt('short_absolute','短久期 ≤3年',f=>val(f,state.basis)!=null&&val(f,state.basis)<=3),opt('medium_long_absolute','中长久期 >3年',f=>val(f,state.basis)!=null&&val(f,state.basis)>3),opt('unknown','无数据',f=>val(f,state.basis)==null)]},
{key:'size',label:'规模',options:bands('size',[['small','<1亿',null,1],['base','1–5亿',1,5],['middle','5–20亿',5,20],['large','≥20亿',20,null]],1e8)},
{key:'operation',label:'运作方式',options:exact('operation',['普通开放','定期开放','持有期','滚动持有'])},
{key:'tags',label:'基金标签',options:orderedTags([...new Set(ctx.funds.flatMap(f=>f.tags||[]))]).map(t=>opt(t,t,f=>(f.tags||[]).includes(t)))},
{key:'age',label:'成立年限',options:bands('age',[['new','<1年',null,1],['young','1–3年',1,3],['mature','3–5年',3,5],['old','≥5年',5,null]])},
{key:'institution',label:'机构持有',options:bands('institution',[['low','<50%',null,50],['middle','50–80%',50,80],['high','≥80%',80,null]])},
{key:'single',label:'单一持有人',options:[opt('low','≤50%',f=>!holderConflict(f)&&(noHolderGe20(f)||(f.concentration!=null&&f.concentration<=50))),opt('high','>50%',f=>!holderConflict(f)&&!noHolderGe20(f)&&f.concentration>50),opt('unknown','无数据',f=>holderConflict(f)||(f.concentration==null&&!noHolderGe20(f)))]},
{key:'holding',label:'最短持有期',options:bands('holding',[['short','<3个月',null,3],['middle','3–12个月',3,12],['long','≥12个月',12,null]])},
{key:'subscribe',label:'申购状态',options:status('subscribe')},
{key:'redeem',label:'赎回状态',options:status('redeem')},
{key:'management_fee',label:'管理费',options:bands('management_fee',[['low','<0.2%',null,.002],['middle','0.2–0.4%',.002,.004],['high','≥0.4%',.004,null]])},
{key:'custodian_fee',label:'托管费',options:bands('custodian_fee',[['low','<0.1%',null,.001],['middle','0.1–0.2%',.001,.002],['high','≥0.2%',.002,null]])},
{key:'sales_fee',label:'销售服务费',options:[opt('zero','不收取',f=>f.sales_fee===0),...bands('sales_fee',[['low','0–0.3%',.000000001,.003],['high','≥0.3%',.003,null]])]},
{key:'gradeP',label:'收益评级',options:levels('P')},{key:'gradeQ',label:'风险评级',options:levels('Q')},
{key:'anomaly',label:'近5年日净值核查',options:[opt('normal','已观测日未触发',f=>f.daily_nav_check?.flag===false),opt('flag','单日涨跌 >10%',f=>f.daily_nav_check?.flag===true),opt('unknown','无日频数据',f=>f.daily_nav_check?.flag==null)]},
{key:'amortized',label:'估值方式',options:[opt('market','非摊余成本',f=>f.amortized===0),opt('amortized','摊余成本',f=>f.amortized===1),opt('unknown','未明确',f=>f.amortized==null)]},
{key:'eligible',label:'可投标签',extra:'policy',options:['通过','不通过','资料不足'].map(v=>opt(v,investabilityLabel(v),f=>eligible(f).status===v))}];}
function chips(g){const active=state.groups[g.key]||[],button=o=>`<button data-chip-group="${g.key}" data-chip="${esc(o.id)}" class="sv3-chip ${active.includes(o.id)?'selected':''}" aria-pressed="${active.includes(o.id)}"${g.key==='tags'?tagHint(o.id):g.key==='recent_tracking'?trackingFilterHint(o.id):''}>${esc(o.label)}</button>`;return `<div class="sv3-chipset"><button data-chip-group="${g.key}" data-chip="" class="sv3-chip ${!active.length?'selected':''}" aria-pressed="${!active.length}">全部</button>${g.key==='tags'?tagGroups.map(tg=>`<div class="sv3-tag-options"><span>${tg.label}</span>${g.options.filter(o=>tg.tags.includes(o.id)).map(button).join('')}</div>`).join(''):g.options.map(button).join('')}</div>`}
function filterRow(g){return `<div class="sv3-filter-row" data-group="${g.key}"><h3>${g.label}${filterHelp[g.key]?` <button type="button" class="sv3-filter-help" data-hint-toggle ${tagHintAttributes(g.label,filterHelp[g.key])} aria-label="${g.label}定义">ⓘ</button>`:''}</h3><div class="sv3-filter-options">${g.extra==='basis'?`<div class="sv3-basis" aria-label="久期计算口径">${[['duration','高频久期'],['announcement_duration','公告久期'],['holdings_duration','重仓券久期']].map(([v,n])=>`<button data-basis="${v}" class="${state.basis===v?'active':''}">${n}</button>`).join('')}</div>`:''}${chips(g)}${g.key==='rating'?`<span class="sv3-grade-legend">${esc(GRADE_RULE_TEXT)}</span>`:''}${g.extra==='policy'?`<button id="edit-policy" class="sv3-policy-edit">修改标准</button><span class="sv3-policy-summary">${esc(policySummary())}</span>`:''}</div></div>`}
function filters(){const gs=groups(),top=['type','style','rating','tags','recent_tracking'],pairs=[['duration','size'],['age','operation'],['institution','single'],['subscribe','redeem']],common=[...top,...pairs.flat()],more=gs.filter(g=>![...common,'eligible'].includes(g.key)),count=more.reduce((n,g)=>n+(state.groups[g.key]||[]).length,0),row=k=>filterRow(gs.find(g=>g.key===k));return `<div class="sv3-filter-pair">${row('type')}${row('style')}</div><div class="sv3-filter-pair grade-tracking">${row('rating')}${row('recent_tracking')}</div>${row('tags')}${pairs.map(pair=>`<div class="sv3-filter-pair">${pair.map(row).join('')}</div>`).join('')}<details class="sv3-more" ${moreOpen?'open':''}><summary><span>更多条件</span><small>${count?'已选 '+count+' 项':'近1月业绩 · 持有体验 · 费率 · 收益与风险评级 · 净值核查'}</small></summary><div class="sv3-more-rows">${more.map(filterRow).join('')}</div></details>${row('eligible')}`}
function ordered(keys){const valid=new Set(defs.map(d=>d[0]));return ['name',...keys.filter(k=>valid.has(k)&&!['name','eligible'].includes(k)),'eligible']}
const columnLabel=key=>defs.find(d=>d[0]===key)?.[1]||key;
const exportColumnLabel=key=>({vol:'近1年年化总波动',down:'近1年年化绝对下行波动',institution:'机构持有占比（%）'}[key]||columnLabel(key));
const headerLabel=key=>({name:'基金产品<span class="sv3-representative"> / 代表份额</span>',ret1m:'近1月<br>累计收益',ann1m:'近1月<br>年化收益',mdd1m:'近1月<br>最大回撤',ann3m:'近3月<br>年化收益',ann1y:'近1年<br>年化收益',ann5y:'近5年<br>年化收益',sharpe1y:'近1年<br>夏普',calmar1y:'近1年<br>卡玛',ann3y:'近3年<br>年化收益',excess_win:'近1年<br>超额周胜率',holding_profit:'持有6个月<br>盈利比例',mdd5y:'近5年<br>最大回撤',vol:'近1年<br>波动',down:'近1年<br>下行波动',sharpe:'近3年<br>夏普',calmar:'近3年<br>卡玛',age:'成立年限<br>（年）',size:'规模<br>（亿元）',institution:'机构<br>占比'}[key]||esc(columnLabel(key)));
const columnHelp={quote_date:'代表份额最近披露净值的日期。',quote_daily:'采用公布的日涨跌幅。',ret1m:filterHelp.ret1m,ann1m:filterHelp.ann1m,mdd1m:filterHelp.mdd1m,next_open:'天天基金销售渠道披露的代表份额下一开放日；未披露或日期已过时显示 —。',anomaly:filterHelp.anomaly,holding_profit:filterHelp.holding_profit,duration:durationDefinitionText('high_frequency'),announcement_duration:durationDefinitionText('announcement'),holdings_duration:durationDefinitionText('holdings'),vol:'近1年真实周收益的样本标准差×√52，年化总波动。',down:'近1年年化绝对下行波动：√[52×mean(min(周收益,0)²)]；零阈值、全部有效周作分母。',size:'最新可得披露净资产，单位亿元。',institution:'最新可得报告期的机构持有人占比，单位%。零值显示0%，缺失显示—。'};
function sortSettings(saved={}){
 const valid=new Set(defs.map(d=>d[0])),seen=new Set(),raw=Array.isArray(saved.sorts)?saved.sorts:saved.sort?[{key:saved.sort,descending:saved.descending!==false}]:[];
 const sorts=raw.filter(s=>s&&valid.has(s.key)&&!seen.has(s.key)&&seen.add(s.key)).map(s=>({key:s.key,descending:s.descending!==false}));
 return {sorts};
}
function restoreSavedView(saved){
 const loaded={...(saved.state||{})};if(Array.isArray(loaded.sorts))loaded.sorts=loaded.sorts.map(s=>s?.key==='win'?{...s,key:'excess_win'}:s);if(loaded.sort==='win')loaded.sort='excess_win';delete loaded.investor;state={...state,...loaded,...sortSettings(loaded)};delete state.sort;delete state.descending;delete state.multiSort;
 if(state.groups?.tags)state.groups.tags=state.groups.tags.map(t=>t==='长久期'?'中长久期':t);if(state.groups?.duration?.some(v=>['short','medium','long','verylong'].includes(v)))state.groups.duration=[];
 for(const key of ['rating','gradeP','gradeQ']){const selected=state.groups?.[key];if(Array.isArray(selected))state.groups[key]=[...new Set(selected.flatMap(value=>/^[A-E]$/.test(value)?[value+'1',value+'2']:[value]))]}
 view=saved.view==='机构可投'?'交易与可投':presets[saved.view]?saved.view:'评价总览';
 const savedCols=[...new Set((saved.cols||presets['评价总览']).map(key=>key==='win'?'excess_win':key))],oldDefault=presets['评价总览'].filter(key=>!['size','institution','ann1y','ann1m'].includes(key));
 const isOldDefault=saved.columnsVersion!==2&&['评价总览','收益与风险'].includes(view)&&savedCols.length===oldDefault.length&&oldDefault.every(key=>savedCols.includes(key));
 cols=ordered(isOldDefault?presets[view]:savedCols);
}
function sortValue(f,key){if(key==='subscribe_upper'&&f.channel?.daily_limit==='无限额')return Number.MAX_VALUE;if(key==='rating')return f.R==null||!Number.isFinite(+f.R)?null:Math.max(0,Math.min(9,Math.floor(+f.R/10)));return val(f,key)}
function compareFunds(a,b){
 for(const sort of state.sorts.length?state.sorts:[{key:'R',descending:true}]){
  const x=sortValue(a,sort.key),y=sortValue(b,sort.key),missing=v=>v==null||(typeof v==='number'&&!Number.isFinite(v));
  if(missing(x)&&missing(y))continue;if(missing(x))return 1;if(missing(y))return -1;
  const difference=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'zh');
  if(difference)return sort.descending?-difference:difference;
 }
 return String(a.id).localeCompare(String(b.id));
}
function changeSort(key){
 const index=state.sorts.findIndex(s=>s.key===key);
 if(index<0)state.sorts.push({key,descending:true});
 else if(state.sorts[index].descending)state.sorts[index].descending=false;
 else state.sorts.splice(index,1);
 page=0;refresh();
}
function moveSort(index,offset){const next=index+offset;if(next<0||next>=state.sorts.length)return;[state.sorts[index],state.sorts[next]]=[state.sorts[next],state.sorts[index]];page=0;refresh()}
function removeSort(index){state.sorts.splice(index,1);page=0;refresh()}
function resetSorting(){state.sorts=[];page=0;refresh()}
function sortHeader(key){
 const index=state.sorts.findIndex(s=>s.key===key),sort=state.sorts[index],label=columnLabel(key),direction=sort?.descending?'降序':'升序',hint=(key==='rating'?'按A1至E2十档排序；同档由下一排序条件决定。':'')+(sort?`第${index+1}优先级，${direction}；${sort.descending?'再次点击改为升序':'再次点击取消此项排序'}。`:`点击按降序添加为第${state.sorts.length+1}排序条件。`);
 return `<th class="sv3-col-${key} ${key==='name'?'sv3-name':''}"${sort?` aria-sort="${index===0?(sort.descending?'descending':'ascending'):'other'}"`:''}><button data-sort="${key}" title="${esc((columnHelp[key]||'')+hint)}" aria-label="${esc(label+'。'+(columnHelp[key]||'')+hint)}"><span class="sv3-head-label">${headerLabel(key)}</span>${sort?` <span class="sv3-sort-arrow">${sort.descending?'↓':'↑'}</span><sup class="sv3-sort-priority">${index+1}</sup>`:''}</button></th>`;
}
function renderSortControls(){
 $('#sort-controls').hidden=!state.sorts.length;
 $('#sort-controls').innerHTML=`<div class="sv3-sort-line"><span class="sv3-sort-label">${state.sorts.length?'排序优先级':'默认排序'}</span><div class="sv3-sort-items">${state.sorts.map((sort,index)=>`<span class="sv3-sort-chip"><b>${index+1}</b><button data-sort-direction="${sort.key}" title="点击循环：降序 → 升序 → 取消">${esc(columnLabel(sort.key))} ${sort.descending?'↓':'↑'}</button><button data-sort-up="${index}" aria-label="上移${esc(columnLabel(sort.key))}排序优先级" ${index===0?'disabled':''}>↑</button><button data-sort-down="${index}" aria-label="下移${esc(columnLabel(sort.key))}排序优先级" ${index===state.sorts.length-1?'disabled':''}>↓</button><button data-sort-remove="${index}" aria-label="移除${esc(columnLabel(sort.key))}排序" title="移除此排序">×</button></span>`).join('')||'<span>综合分 ↓</span>'}</div><button id="reset-sorts">清空排序</button><span class="sv3-sort-help" title="前项相同才按后项排序；分数按原值比较，缺失值始终置底。">点击表头：降序 → 升序 → 取消</span></div>`;
 $('#reset-sorts').onclick=resetSorting;
 document.querySelectorAll('[data-sort-direction]').forEach(button=>button.onclick=()=>changeSort(button.dataset.sortDirection));
 document.querySelectorAll('[data-sort-up]').forEach(button=>button.onclick=()=>moveSort(+button.dataset.sortUp,-1));
 document.querySelectorAll('[data-sort-down]').forEach(button=>button.onclick=()=>moveSort(+button.dataset.sortDown,1));
 document.querySelectorAll('[data-sort-remove]').forEach(button=>button.onclick=()=>removeSort(+button.dataset.sortRemove));
}
export function mountScreener(context){searchUI=null;ctx=context;const carried=window.bondWorkspace?.takeFilters();if(carried)restoreSavedView(carried);cols=ordered(cols);$('#app').innerHTML=`<div class="portal-module-heading"><div><h2>基金筛选</h2><p></p></div><button class="pro-history-jump" type="button"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8a7.3 7.3 0 1 1 1 6M3 3v5h5M10 6v4l3 2"/></svg>历史选基名单</button></div><section class="sv3-filters" aria-label="基金筛选条件"><div class="sv3-filter-toolbar"><div class="sv3-search-control"><div class="sv3-search"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input id="search-funds" role="combobox" aria-label="搜索基金名称、代码或经理" aria-autocomplete="list" aria-controls="fund-suggestions" aria-expanded="false" autocomplete="off" value="${esc(state.q)}" placeholder="输入基金代码、名称、经理或公司"><button type="button" id="clear-search" aria-label="清空搜索" title="清空搜索">×</button></div><div id="fund-suggestions" class="sv3-search-list" role="listbox" aria-label="匹配基金" hidden></div><div class="sv3-search-feedback" role="status" aria-live="polite" hidden></div></div><div class="sv3-filter-actions"><button id="save-view">保存筛选</button><button id="load-view">载入筛选</button><button id="reset-all">重置</button></div></div><div class="sv3-filter-body">${filters()}</div></section><section class="sv3-results"><div class="sv3-resultbar"><div id="count"></div><div class="sv3-table-actions"><select id="preset" aria-label="表格视图">${Object.keys(presets).map(v=>`<option ${view===v?'selected':''}>${v}</option>`).join('')}</select><button id="columns">指标列</button><button id="export-screen">导出</button><button class="primary" id="go-pk">基金对比 <span id="selected-num">${ctx.basket.size}</span></button></div></div><div class="public-quote-bar" hidden><span id="public-quote-state" role="status"></span><button type="button" id="public-quote-refresh">刷新净值</button></div><div class="sv3-active" id="active-filters"></div><div class="sv3-sort-controls" id="sort-controls" aria-label="当前排序条件"></div><div class="sv3-table-scroll"><table class="sv3-table"><thead id="table-head"></thead><tbody id="rows"></tbody></table></div><div id="screen-pagination"></div><div class="sv3-footnote"><span>评分信号 ${esc(ctx.scoreDate)} · 风险分越高，池内相对更稳健</span></div></section>`;
const historyHost=document.createElement('div');
const inlineHistory=!document.body.classList.contains('cobalt');
if(inlineHistory){
 $('.sv3-filters').insertAdjacentHTML('afterbegin','<h3 class="portal-subtitle pro-filter-title">筛选条件</h3>');
 $('.sv3-resultbar').insertAdjacentHTML('afterbegin','<h3 class="portal-subtitle">基金列表</h3>');
 $('.sv3-resultbar').insertBefore($('#active-filters'),$('.sv3-table-actions'));
 $('.sv3-results').append(historyHost);
}
else $('.portal-module-heading').after(historyHost);
historyCleanup?.();historyCleanup=mountSelectionHistory(historyHost,ctx,{inline:inlineHistory});
 $('.pro-history-jump').onclick=()=>{historyHost.scrollIntoView({block:'start'});historyHost.querySelector('h3')?.focus({preventScroll:true})};
 const fold=document.createElement('button');
 fold.id='toggle-filters';fold.className='pro-fold';fold.setAttribute('aria-expanded','true');fold.textContent='收起筛选';
 const body=$('.sv3-filter-body');body.id='filter-body';fold.setAttribute('aria-controls',body.id);
 fold.onclick=()=>{body.hidden=!body.hidden;fold.textContent=body.hidden?'展开筛选':'收起筛选';fold.setAttribute('aria-expanded',String(!body.hidden))};
 $('.sv3-filter-actions').append(fold);
 if(matchMedia('(max-width:760px)').matches)fold.click();
window.bondWorkspace?.mountScreen({refresh,snapshot:()=>({state,cols,view,columnsVersion:3})});
bindFilters();searchUI=bindFundSearch({root:$('.sv3-search-control'),funds:ctx.funds,getQuery:()=>state.q,getSelected:()=>ctx.funds.find(f=>f.id===state.selectedProduct),getVisibleCount:()=>filtered.length,onQuery:q=>{state.q=q;state.selectedProduct=null;page=0;refresh()},onSelect:f=>{state.q=f.code;state.selectedProduct=f.id;page=0;refresh()}});$('#go-pk').onclick=()=>ctx.navigate('pk');$('#preset').onchange=e=>{view=e.target.value;cols=ordered(presets[view]);refresh()};$('#columns').onclick=editColumns;$('#export-screen').onclick=exportCSV;
$('#public-quote-refresh').onclick=()=>refreshQuotes(true);
const repaintQuotes=()=>{if(cols.some(isQuote))refresh()};
window.addEventListener('quote-book',repaintQuotes);
updateQuoteBar();refresh();return {refresh,dispose:()=>{window.removeEventListener('quote-book',repaintQuotes);historyCleanup?.();historyCleanup=null}};}
function bindFilters(){$('.sv3-more').ontoggle=e=>{moreOpen=e.currentTarget.open};document.querySelectorAll('[data-chip]').forEach(b=>b.onclick=()=>{const k=b.dataset.chipGroup,v=b.dataset.chip,a=state.groups[k]||[];state.groups[k]=!v?[]:a.includes(v)?a.filter(x=>x!==v):[...a,v];page=0;refreshFilters();refresh()});document.querySelectorAll('[data-basis]').forEach(b=>b.onclick=()=>{state.basis=b.dataset.basis;page=0;refreshFilters();refresh()});$('#reset-all').onclick=()=>{state.q='';state.selectedProduct=null;state.groups={type:['中长期纯债','短债']};state.basis='duration';state.sorts=[];page=0;$('#search-funds').value='';refreshFilters();refresh()};$('#edit-policy').onclick=editPolicy;$('#save-view').onclick=()=>{if(saveLocal('bond-filter-chips-v3',{state,cols,view,columnsVersion:3}))ctx.toast('筛选、排序和指标列已保存')};$('#load-view').onclick=()=>{try{const x=JSON.parse(localStorage.getItem('bond-filter-chips-v3'));if(!x)return ctx.toast('还没有保存的筛选');restoreSavedView(x);localStorage.setItem('bond-filter-chips-v3',JSON.stringify({state,cols,view,columnsVersion:3}));page=0;mountScreener(ctx)}catch{ctx.toast('保存的筛选无法读取')}};}
function refreshFilters(){$('.sv3-filter-body').innerHTML=filters();bindFilters()}
function matches(f,gs){if(state.selectedProduct&&f.id!==state.selectedProduct)return false;if(state.q&&!matchesFund(f,state.q,[f.company,f.manager]))return false;return gs.every(g=>{const a=state.groups[g.key]||[];return !a.length||g.options.some(o=>a.includes(o.id)&&o.test(f))})}
function refresh(){if(!$('#table-head'))return;$('.public-quote-bar').hidden=!cols.some(isQuote);const gs=groups(),active=gs.filter(g=>state.groups[g.key]?.length);filtered=ctx.funds.filter(f=>matches(f,active)).sort(compareFunds);page=Math.max(0,Math.min(page,Math.ceil(filtered.length/PAGE_SIZE)-1));$('#count').innerHTML=`<strong>${filtered.length.toLocaleString()}</strong> <span>个产品 / ${ctx.funds.length.toLocaleString()}</span>`;$('#selected-num').textContent=ctx.basket.size;searchUI?.refresh();
const selected=gs.flatMap(g=>(state.groups[g.key]||[]).map(id=>({key:g.key,id,label:g.label+'：'+(g.options.find(o=>o.id===id)?.label||id)})));const sortSig=JSON.stringify([state.sorts,cols]);
 if($('#active-filters').dataset.sig!==JSON.stringify(selected)){
 $('#active-filters').dataset.sig=JSON.stringify(selected);
 $('#active-filters').innerHTML=selected.length?selected.map(x=>`<button data-remove-group="${x.key}" data-remove-chip="${esc(x.id)}">${esc(x.label)} <span>×</span></button>`).join(''):'<span>未加筛选</span>';
}
if($('#table-head').dataset.sortSig!==sortSig){$('#table-head').dataset.sortSig=sortSig;renderSortControls();$('#table-head').innerHTML='<tr><th class="sv3-pick">对比</th>'+cols.map(sortHeader).join('')+'</tr>';}
$('#rows').innerHTML=filtered.slice(page*PAGE_SIZE,page*PAGE_SIZE+PAGE_SIZE).map(f=>`<tr><td class="sv3-pick"><input type="checkbox" aria-label="选择 ${esc(f.name)}" data-pick="${f.id}" ${ctx.basket.has(f.id)?'checked':''}></td>${cols.map(k=>`<td class="sv3-col-${k} ${k==='name'?'sv3-name':k==='tags'?'sv3-tags':k==='eligible'?'sv3-eligible':''}">${cell(f,k)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${cols.length+1}" class="sv3-empty">没有符合条件的产品。可移除上方条件或重置筛选。</td></tr>`;renderPagination($('#screen-pagination'),{page:page+1,totalPages:Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)),summary:filtered.length?`显示 ${page*PAGE_SIZE+1}–${Math.min((page+1)*PAGE_SIZE,filtered.length)} / ${filtered.length} 个产品`:'暂无匹配产品',label:'基金筛选分页',empty:!filtered.length,onChange:next=>{page=next-1;refresh();$('.sv3-table-scroll').scrollTop=0}});
window.bondWorkspace?.updateResults({filtered,universe:ctx.funds.length,pageRows:filtered.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE),basket:ctx.basket,cols,cell,columnLabel});
document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>changeSort(b.dataset.sort));document.querySelectorAll('[data-pick]').forEach(b=>b.onchange=()=>ctx.add(b.dataset.pick));document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>ctx.open(b.dataset.open));document.querySelectorAll('[data-fee]').forEach(b=>b.onclick=async()=>ctx.showShares(await ctx.load(b.dataset.fee)));document.querySelectorAll('[data-remove-chip]').forEach(b=>b.onclick=()=>{state.groups[b.dataset.removeGroup]=(state.groups[b.dataset.removeGroup]||[]).filter(v=>v!==b.dataset.removeChip);page=0;refreshFilters();refresh()});document.querySelectorAll('[data-policy]').forEach(b=>b.onclick=()=>{const f=ctx.funds.find(f=>f.id===b.dataset.policy);showInvestability(f,{allowEdit:true})});}

const metricWindows={ret1m:'1m',ann1m:'1m',mdd1m:'1m',ann3m:'3m',ann1y:'1y',ann5y:'5y',sharpe1y:'1y',calmar1y:'1y',ann3y:'3y',mdd5y:'5y',sharpe:'3y',calmar:'3y',vol:'1y',down:'1y'};
function metricCell(f,k,v){const m=f.metrics?.[metricWindows[k]],basis=k==='down'?'年化绝对下行波动：周收益零阈值、全部有效周分母。':k==='vol'?'总收益波动，周频年化。':'',title=basis+(m?`实际区间：${m.start||'—'} 至 ${m.end||'—'}；有效周数：${m.n??'—'}${m.full_window===false?'；按实际历史计算':m.full_window===true?'；完整窗口':''}`:'暂无可比观测'),value=percents.has(k)?pct(v):num(v);return `<span class="sv3-metric ${['ret1m','ann1m','ann3m','ann1y','ann3y','ann5y'].includes(k)?'sv3-return':['mdd1m','mdd5y'].includes(k)?'sv3-risk':''}" tabindex="0" title="${esc(title)}">${value}</span>`}
function excessWinCell(f){
 const m=f.excess_weekly_1y,valid=m?.value!=null&&Number.isFinite(m.value),benchmark=m?.benchmark||'同类当周平均收益（产品去重后的等权算术平均）';
 const title=`基金周收益严格超过同类当周平均收益的周数／有效可比周数；持平不算跑赢，缺失不填零。基准：${benchmark}。跑赢周数／有效可比周数：${m?.wins??'—'}／${m?.n??'—'}；实际区间：${m?.start||'—'} 至 ${m?.end||'—'}${m?.full_window===false?'；期限不足或存在不可比周，按可用观测计算':m?.full_window===true?'；完整窗口':''}${m?.excluded_weeks!=null?'；排除不可比周数：'+m.excluded_weeks:''}${m?.peer_min_n!=null?'；最少同类产品数：'+m.peer_min_n:''}${valid?'':'；暂无有效可比胜率'}`;
 return `<span class="sv3-metric sv3-excess-win" tabindex="0" title="${esc(title)}" aria-label="${esc((valid?pct(m.value):'—')+'。'+title)}">${valid?pct(m.value):'—'}${m?.wins!=null&&m?.n!=null?`<small>${m.wins}／${m.n} 周</small>`:''}</span>`;
}
function cell(f,k){if(isQuote(k))return renderQuoteCell(lookup(f.code),k);const v=val(f,k);if(k==='name')return `<button class="sv3-fundlink" data-open="${f.id}">${esc(f.name)}</button><small class="sv3-fund-meta">${esc(f.code)} <span><i aria-hidden="true">· </i>${esc(f.type)} · ${esc(f.style)}</span></small>${trackingChips(f)}${f.score_reference?`<small class="score-history-note">${esc(f.score_observation_label)}</small>`:''}`;if(k==='rating')return `<span class="sv3-rating grade-${f.R==null?'unrated':grade(f.R)}" tabindex="0" title="${esc(gradeDescription(f))}" aria-label="${esc(gradeDescription(f))}">${rating(f.R)==='未评级'?'未评级':rating(f.R)+'级'}</span>`;if(['R','P','Q'].includes(k)){const score=grade(v)==='未评级'?'<span class="sv3-missing" title="暂无可用评分">—</span>':`<span class="sv3-score-cell grade-${grade(v)}" tabindex="0" title="${esc(gradeDescription(f,k))}" aria-label="${esc(columnLabel(k)+' '+scoreDisplay(v)+'分，'+rating(v)+'级。'+gradeDescription(f,k))}"><strong class="sv3-score">${scoreDisplay(v)}</strong><span class="sv3-score-level">${rating(v)}</span></span>`;return score;}if(k==='tags')return orderedTags(f.tags).map(t=>`<span class="sv3-tag" tabindex="0"${tagHint(t,f)}>${esc(t)}</span>`).join('')||'<span class="sv3-missing">—</span>';if(k==='eligible'){const e=eligible(f);return `<button data-policy="${f.id}"${investabilityHintAttributes(f)} class="sv3-invest ${e.status==='通过'?'pass':e.status==='不通过'?'fail':'pending'}">${investabilityLabel(e.status)}</button>`}if(k==='duration')return v==null?'—':`<span class="sv3-duration-value" title="${esc(durationNote(f))}">${num(v)}</span>`;if(k==='fees')return `<button class="sv3-link" data-fee="${f.id}">费率与限额 ↗</button>`;if(k==='anomaly')return `<span tabindex="0" data-hint-toggle ${tagHintAttributes('日净值核查',dailyCheckHint(f))} class="${f.daily_nav_check?.flag?'sv3-alert':''}">${f.daily_nav_check?.flag==null?'无日频数据':f.daily_nav_check.flag?'待核查':'已观测日未触发'}</span>`;if(['subscribe','redeem'].includes(k))return esc(v||'未披露');if(k==='size')return v==null?'—':`<span tabindex="0" title="最新可得披露净资产，单位亿元；报告期 ${esc(f.size_date||'未披露')}">${num(v/1e8)}</span>`;if(k==='holding_profit'){const h=f.holding_experience;return `<span tabindex="0" title="${esc('近3年逐周买入、持有6个自然月，期满后7天内首个真实净值为终点；复权净值收益大于0的区间数/有效区间数。'+(h?`统计区间 ${h.start||'—'} 至 ${h.end||'—'}；盈利 ${h.wins||0} / ${h.n||0} 次；未另计申赎费。`:''))}">${pct(v)}</span>`}if(k==='excess_win')return excessWinCell(f);if(metricWindows[k])return metricCell(f,k,v);if(percents.has(k))return pct(v);if(k==='concentration'&&holderConflict(f))return '<span class="sv3-alert" title="同报告期单一持有人披露存在冲突">待核实</span>';if(k==='concentration'&&v==null&&noHolderGe20(f))return '<span title="完整报告已确认无单一投资者达到或超过20%">&lt;20%</span>';if(k==='concentration'&&v!=null)return `<span title="最新可得披露 · 报告期 ${esc(concentrationDate(f))}">${num(v)}%</span>`;if(k==='institution')return v==null?'—':`<span title="${esc('机构持有报告期 '+(f.institution_date||'未披露')+'；'+(f.institution_source||''))}">${num(v)}%<small>${esc(f.institution_date||'报告期未披露')}</small></span>`;if(k==='concentration')return v==null?`<span class="holder-disclosure-text">${SINGLE_HOLDER_UNDISCLOSED}</span>`:num(v)+'%';if(typeof v==='number')return num(v,k==='share_count'?0:2);return esc(v)}
function editColumns(){$('#modalbody').innerHTML=`<h2>选择表格指标</h2><p class="muted">按需选择指标与期限。基金名称在最左，可投标签在最后。</p>${[...new Set(defs.map(d=>d[2]))].map(g=>`<section class="sv3-colgroup"><h3>${g}</h3><div>${defs.filter(d=>d[2]===g).map(([k,n])=>`<label><input type="checkbox" data-col="${k}" ${cols.includes(k)?'checked':''} ${['name','eligible'].includes(k)?'disabled':''}>${n}</label>`).join('')}</div></section>`).join('')}<button id="apply-columns" class="primary">应用</button>`;$('#modal').showModal();$('#apply-columns').onclick=()=>{cols=ordered(defs.filter(([k])=>['name','eligible'].includes(k)||$(`[data-col="${k}"]`).checked).map(d=>d[0]));$('#modal').close();refresh()};}
function editPolicy(){$('#modalbody').innerHTML=`<h2>自定义可投标准</h2><p class="muted">基金筛选、评价和对比共用这套条件。</p><div class="sv3-policy-grid"><label>规则名称<input id="policy-title" value="${esc(policy.name)}"></label>${[['size','净资产至少（亿元）'],['age','成立至少（年）'],['single','单一持有人不超过（%）'],['institutionMax','机构持有占比不超过（%）'],['fee','管理费不超过（%）'],['amount','计划申购金额（元）']].map(([k,n])=>`<label>${n}<input data-rule="${k}" type="number" min="0" value="${policy[k]??''}" placeholder="不限制"></label>`).join('')}<label class="sv3-check"><input id="policy-open" type="checkbox" ${policy.open?'checked':''}>要求完全开放申购</label><label class="sv3-check"><input id="policy-redeem" type="checkbox" ${policy.redeem?'checked':''}>要求开放赎回</label></div><p class="muted">单一投资者持有份额：最新报告未披露达到或超过20%的情况时，该项通过。</p><p class="muted">申赎状态和限额采用天天基金销售渠道数据。</p><button id="apply-policy" class="primary">保存并应用</button>`;if(!$('#modal').open)$('#modal').showModal();$('#apply-policy').onclick=()=>{policy.name=$('#policy-title').value||'我的可投标准';document.querySelectorAll('[data-rule]').forEach(e=>policy[e.dataset.rule]=e.value===''?null:+e.value);policy.open=$('#policy-open').checked;policy.redeem=$('#policy-redeem').checked;admissionCache=new WeakMap();saveLocal('bond-invest-policy-v1',policy);$('#modal').close();refreshFilters();refresh()};}
function exportCSV(){
 const encode=x=>'"'+String(x??'').replace(/"/g,'""')+'"',coverage=cols.filter(k=>metricWindows[k]),hasExcess=cols.includes('excess_win'),excessLabel=columnLabel('excess_win');
 const excessFields=['跑赢周数','有效可比周数','实际起始','实际截至','窗口起始周标识','窗口截至周标识','窗口覆盖','比较基准','排除不可比周数','最少同类产品数'];
 const head=[...cols.map(k=>exportColumnLabel(k)+(percents.has(k)?'（%）':'')),...coverage.flatMap(k=>['实际起始','实际截至','有效周数','窗口覆盖'].map(x=>exportColumnLabel(k)+'·'+x)),...(hasExcess?excessFields.map(x=>excessLabel+'·'+x):[])];
 const rows=filtered.map(f=>{
  const values=cols.map(k=>{let v=val(f,k);if(k==='tags')v=orderedTags(f.tags).join('|');if(k==='concentration'&&noHolderGe20(f))v='<20%';if(k==='size'&&v!=null)v/=1e8;if(percents.has(k)&&v!=null)v*=100;return v});
  const windows=coverage.flatMap(k=>{const m=f.metrics?.[metricWindows[k]];return[m?.start,m?.end,m?.n,m?.full_window===false?'可用历史':m?.full_window===true?'完整窗口':'未注明']});
  const m=f.excess_weekly_1y,excess=hasExcess?[m?.wins,m?.n,m?.start,m?.end,m?.start_week,m?.end_week,m?.full_window===false?'可用历史':m?.full_window===true?'完整窗口':'未注明',m?.benchmark,m?.excluded_weeks,m?.peer_min_n]:[];
  return [...values,...windows,...excess].map(encode).join(',');
 });
 const text='\ufeff'+head.map(encode).join(',')+'\n'+rows.join('\n'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='基金产品筛选_固定期限.csv';a.click();URL.revokeObjectURL(url);
}
