import {readJSON,showFailure} from './resources.js';
let rememberedResearch=null;
function treatment(){
 try{return localStorage.getItem('bond-factor-return-treatment')}catch{return null}
}
import {mountScoringResearch} from './scoring-research.js';
import {matchesFactor} from './factor-search.js';
import {createResearchLab} from './research-lab.js';
import {renderPagination} from './pagination.js';
const DATASETS = [
  {id:'pure_mix_style',label:'全部纯债（混选）',pool:'全部纯债',style:'混选',peer:true,mixed:true},
  {id:'pure_rate',label:'纯债利率',pool:'全部纯债',style:'利率型',peer:true},
  {id:'pure_credit',label:'纯债信用',pool:'全部纯债',style:'信用型',peer:true},
  {id:'pure_mix_type',label:'全部纯债（混选）',pool:'全部纯债',style:'混选',mixed:true},
  {id:'long_all',label:'中长期纯债',pool:'中长期纯债',style:'全部'},
  {id:'short_all',label:'短债',pool:'短债',style:'全部'},
  {id:'primary_all',label:'一级债基',pool:'一级债基',style:'全部'}
];
const SCORE_INPUTS = new Set(['factor_0366','factor_0367','factor_0368']);
const PAGE_SIZE = 25;
const MIN_PERIODS = 2;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const numeric = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const fixed = (value, digits = 3) => numeric(value) === null ? '—' : Number(value).toFixed(digits);
const percent = value => numeric(value) === null ? '—' : `${(Number(value) * 100).toFixed(2)}%`;
const collator = new Intl.Collator('zh-CN', {numeric:true});
const SCORE_HELP = '收益RankIC和RankICIR按当前选基方向调整后，在当前研究分类内分别排名，百分位各占50%，范围0–100。有至少2个有效信号且IC、IR均可计算即可展示；回撤IC不参与。双向因子默认高值优先，可切换低值优先；不按历史效果自动选方向。分类筛选和搜索不改变评分。';

const COLUMNS = [
  {key:'name', label:'因子名称', type:'text'},
  {key:'category', label:'因子分类', type:'text'},
  {key:'score', label:'收益预测综合分', format:v=>fixed(v,1), help:SCORE_HELP},
  {key:'RankIC', label:'RankIC', format:percent, help:'3MAD截尾与标准化后的因子值与未来收益的秩相关系数，以百分数显示，保留因子值本身的正负相关。'},
  {key:'RankICIR', label:'RankICIR', format:v=>fixed(v), help:'各期收益RankIC均值 / 标准差，不年化。'},
  {key:'drawdown_IC', label:'未来回撤 RankIC', format:percent, help:'各信号日因子值与未来12周最大回撤损失幅度的Spearman秩相关，再取各期均值。回撤以正数计；负相关表示高因子值对应较小回撤，正相关表示对应较大回撤。'},
  {key:'coverage', label:'截面覆盖率', format:percent, more:true},
  {key:'portfolio_status', label:'组合检验状态', type:'text', format:v=>esc(v||'—'), more:true},
  {key:'monotonicity', label:'分组单调性', format:v=>fixed(v), help:'中长期及一级分10组，短债分5组；计算各组未来12周收益均值与组号的Spearman相关系数。'},
  {key:'group_periods', label:'分组可比期数', format:v=>fixed(v,0), more:true, help:'全部分组收益均可比的共同有效信号期数，中长/一级10组、短债5组，与收益IC有效期分别统计。'},
  {key:'long_annual', label:'多头年化收益', format:percent},
  {key:'benchmark_annual', label:'基准年化收益', format:percent, more:true},
  {key:'ls_annual', label:'多空年化收益', format:percent, help:'每个调仓期初多头与空头各1单位敞口，净资产路径为1＋多头累计收益−空头累计收益；实际日数复合年化。'},
  {key:'excess_bp', label:'基准超额 / bp', format:v=>fixed(v,1), help:'多头复合年化收益率减同区间同类平均复合年化收益率，1bp=0.01个百分点。'},
  {key:'long_sharpe', label:'夏普组合 / 基准', exportLabel:'组合夏普', pairedMetric:'benchmark_sharpe', format:v=>fixed(v,2), help:'左为组合，右为同类平均；按组合夏普排序。超额周收益均值 / 超额周收益样本标准差×√52；无风险收益采用滞后1年期国债，至少13周；双方使用相同真实周端点。'},
  {key:'benchmark_sharpe', label:'基准夏普', format:v=>fixed(v,2), more:true, help:'同类平均超额周收益均值 / 超额周收益样本标准差×√52；无风险收益采用滞后1年期国债，至少13周；与组合使用相同真实周端点。'},
  {key:'long_vol', label:'多头年化波动', format:percent, more:true},
  {key:'benchmark_vol', label:'基准年化波动', format:percent, more:true},
  {key:'long_mdd', label:'多头最大回撤', format:percent},
  {key:'benchmark_mdd', label:'基准最大回撤', format:percent, more:true},
  {key:'relative_mdd', label:'相对净值回撤', format:percent, help:'组合净值 / 同类平均净值所得相对净值的最大回撤，使用共同真实周端点。'},
  {key:'monthly_excess_win', label:'自然月超额胜率', format:percent, help:'完整自然月内组合收益严格高于同类平均的月数 / 有效可比月数。持平计分母，首尾不完整月排除，缺失不填零。'},
  {key:'holding_excess_win', label:'调仓持有期超额胜率', format:percent, more:true, help:'在调仓持有期内跑赢基准的有效期占比，非完整自然月胜率。'},
  {key:'turnover', label:'双边换手率', format:percent, help:'相邻调仓目标权重绝对变化之和的平均值，买入与卖出两侧均计入；首期不计。'}
];

// The domain is built from the whole selected research class, before filtering.
// Paired portfolio / benchmark metrics share their domain for direct comparison.
const BAR_METRICS = {
  score:{kind:'score',tone:'score'},
  RankIC:{kind:'signed',tone:'ic'},
  RankICIR:{kind:'signed',tone:'ir'},
  drawdown_IC:{kind:'signed',tone:'ic'},
  monotonicity:{kind:'signed',tone:'monotonicity'},
  long_annual:{kind:'signed',tone:'return',domain:'annual_return'},
  benchmark_annual:{kind:'signed',tone:'return',domain:'annual_return'},
  ls_annual:{kind:'signed',tone:'lsreturn'},
  excess_bp:{kind:'signed',tone:'excess'},
  group_spread_bp:{kind:'signed',tone:'excess'},
  long_sharpe:{kind:'signed',tone:'sharpe',domain:'sharpe'},
  benchmark_sharpe:{kind:'signed',tone:'sharpe',domain:'sharpe'},
  long_vol:{kind:'nonnegative',tone:'risk',domain:'volatility'},
  benchmark_vol:{kind:'nonnegative',tone:'risk',domain:'volatility'},
  long_mdd:{kind:'nonnegative',tone:'risk',domain:'drawdown'},
  benchmark_mdd:{kind:'nonnegative',tone:'risk',domain:'drawdown'},
  relative_mdd:{kind:'nonnegative',tone:'risk',domain:'drawdown'},
  coverage:{kind:'ratio',tone:'coverage'},
  monthly_excess_win:{kind:'ratio',tone:'win'},
  holding_excess_win:{kind:'ratio',tone:'win'},
  turnover:{kind:'nonnegative',tone:'neutral'},
  periods:{kind:'nonnegative',tone:'count'},
  group_periods:{kind:'nonnegative',tone:'count'},
  weeks:{kind:'nonnegative',tone:'count'},
  holding_periods:{kind:'nonnegative',tone:'count'},
  holding_win_n:{kind:'nonnegative',tone:'count'},
  gap_periods:{kind:'nonnegative',tone:'count'}
};

export function metricScales(rows) {
  const domains=new Map();
  for(const [key,config] of Object.entries(BAR_METRICS)) {
    const domainKey=config.domain||key;
    if(!domains.has(domainKey)) domains.set(domainKey,[]);
    for(const row of rows) {const value=numeric(row[key]);if(value!==null)domains.get(domainKey).push(value);}
  }
  const scales={};
  for(const [key,config] of Object.entries(BAR_METRICS)) {
    const values=domains.get(config.domain||key);
    if(!values.length) continue;
    const low=Math.min(...values),high=Math.max(...values);
    let min=0,max=1;
    if(config.kind==='signed') {max=Math.max(Math.abs(low),Math.abs(high))||1;min=-max;}
    else if(config.kind==='score') {min=Math.min(0,low);max=Math.max(100,high);}
    else if(config.kind==='ratio') {min=Math.min(0,low);max=Math.max(1,high);}
    else {min=Math.min(0,low);max=Math.max(0,high);if(min===max)max=1;}
    scales[key]={min,max,tone:config.tone,kind:config.kind,paired:Boolean(config.domain),allZero:low===0&&high===0};
  }
  return scales;
}

export function metricBarGeometry(value,scale) {
  const number=numeric(value);
  if(number===null||!scale||!Number.isFinite(scale.max-scale.min)||scale.max<=scale.min) return null;
  const magnitude=Math.max(Math.abs(scale.min),Math.abs(scale.max));
  return {zero:0,left:0,width:Math.min(100,Math.abs(number)/magnitude*100),negative:number<0};
}

// Default metrics fit a 1440px desktop without reducing text size.
// Names wrap; paired Sharpe and month counts use two lines instead of wide tracks.
function metricColumnWidth(column){return ({name:178,category:74,score:78,RankIC:76,RankICIR:76,drawdown_IC:82,monotonicity:72,long_annual:78,ls_annual:78,excess_bp:76,long_sharpe:96,long_mdd:78,relative_mdd:78,monthly_excess_win:84,turnover:78,portfolio_status:220}[column.key]||100)}
function categoryLabel(category){return ({'收益表现':'收益表现','风险特征':'风险特征','风险调整收益':'风险调整<br>收益','收益归因':'收益归因','市场情景表现':'市场情景<br>表现','产品特征':'产品特征'}[category]||esc(category))}
function metricHeaderLabel(column){return ({drawdown_IC:'未来回撤<br>RankIC',score:'收益预测<br>综合分',monotonicity:'分组<br>单调性',long_annual:'多头年化<br>收益',ls_annual:'多空年化<br>收益',excess_bp:'基准超额<br>bp',long_sharpe:'夏普',long_mdd:'多头最大<br>回撤',relative_mdd:'相对净值<br>回撤',monthly_excess_win:'自然月<br>超额胜率',turnover:'双边<br>换手率'}[column.key]||esc(column.label))}

function metricHTML(row,column,scales,scope) {
  if(column.pairedMetric) {
    const single={...column,pairedMetric:null};
    return `<span class="research-paired-metric"><span class="research-paired-item"><span class="research-paired-label">组合</span>${metricHTML(row,single,scales,scope)}</span><span class="research-paired-item"><span class="research-paired-label">基准</span>${metricHTML(row,{...single,key:column.pairedMetric},scales,scope)}</span></span>`;
  }
  const value=row[column.key];
  let formatted=column.format?column.format(value):esc(value??'—');
  if(column.key==='monthly_excess_win' && numeric(value)!==null) formatted+=` <small class="research-win-count">${fixed(row.monthly_win_n,0)}/${fixed(row.monthly_comparable_n,0)}</small>`;
  const scale=scales[column.key];
  const bar=metricBarGeometry(value,scale);
  if(!bar) return formatted;
  const range=`${column.format(scale.min)} 至 ${column.format(scale.max)}`;
  const title=`${scope} · ${range}。${column.help||''}`;
  return `<span class="research-metric research-metric--${scale.tone} ${scale.min<0?'is-signed':''}" data-metric="${column.key}" data-min="${scale.min}" data-max="${scale.max}" data-value="${Number(value)}" title="${esc(title)}"><span class="research-metric-zero" aria-hidden="true" style="left:${bar.zero}%"></span><span class="research-metric-fill ${bar.negative?'is-negative':''}" aria-hidden="true" style="left:${bar.left}%;width:${bar.width}%"></span><span class="research-metric-value">${formatted}</span></span>`;
}

// Ties receive the same average percentile; a single observation is neutral.
function percentiles(rows, key) {
  const ordered = rows.map((row,index)=>({index,value:row[key]})).sort((a,b)=>a.value-b.value);
  const result = new Map();
  for (let start=0; start<ordered.length;) {
    let end=start+1;
    while(end<ordered.length && ordered[end].value===ordered[start].value) end++;
    const percentile = ordered.length===1 ? 50 : ((start+end-1)/2)/(ordered.length-1)*100;
    for (let index=start; index<end; index++) result.set(ordered[index].index,percentile);
    start=end;
  }
  return result;
}

export function scoreFactors(rows) {
  const scored = rows.map(row=>({...row, score:null}));
  const eligible = scored.filter(row=>numeric(row.periods)>=MIN_PERIODS && numeric(row.RankIC)!==null && numeric(row.RankICIR)!==null && [1,-1].includes(row.direction));
  const oriented = eligible.map(row=>({RankIC:row.RankIC*row.direction,RankICIR:row.RankICIR*row.direction}));
  const ic = percentiles(oriented,'RankIC');
  const ir = percentiles(oriented,'RankICIR');
  eligible.forEach((row,index)=>{row.score=(ic.get(index)+ir.get(index))/2;});
  return scored;
}

export function sortFactors(rows, key, direction='desc') {
  const column = COLUMNS.find(item=>item.key===key);
  return [...rows].sort((left,right)=>{
    const a = column?.type==='text' ? (left[key] || null) : numeric(left[key]);
    const b = column?.type==='text' ? (right[key] || null) : numeric(right[key]);
    if(a===null && b!==null) return 1;
    if(b===null && a!==null) return -1;
    if(a!==null && b!==null) {
      const delta = column?.type==='text' ? collator.compare(a,b) : a-b;
      if(delta) return delta*(direction==='asc'?1:-1);
    }
    return collator.compare(left.key||'',right.key||'');
  });
}

function scoreReason(row) {
  if(numeric(row.periods)===null || numeric(row.periods)<MIN_PERIODS) return '暂无两个有效信号用于计算ICIR';
  if(![1,-1].includes(row.direction)) return '双向组合检验结果尚未载入';
  if(numeric(row.RankIC)===null || numeric(row.RankICIR)===null) return '收益IC或IR缺失，暂不评分';
  return (row.periods<12?`当前仅${row.periods}个有效信号。`:'')+SCORE_HELP;
}

function normalizeRows(data, registry) {
  const definitions = new Map((registry.factors||[]).map(factor=>[factor['因子']||factor.key,factor]));
  return data.filter(row=>!row.period || row.period==='全期').map(row=>{
    const key = row.key;
    const definition = definitions.get(key)||{};
    const displayId=row.display_id||definition.display_id||key;
    const windowMonths=numeric(row.window_months??definition.window_months??definition['窗口月']);
    const windowLabel=row.window_label||definition.window_label||(windowMonths>0?`${windowMonths}个月`:'');
    const frequency=row.frequency||definition.frequency||definition['估计采样']||'';
    const specification=[windowLabel,frequency].filter(Boolean).join(' · ');
    return {...row, key, displayId, windowMonths, windowLabel, frequency, specification, name:String(row.name||definition.display_name||definition['显示名称']||'未命名因子').replaceAll('与Wind投资类型指数相比的','相对类型指数的').replaceAll('Wind投资类型指数','类型指数').replaceAll('Wind','指数'), category:definition['网站用途']||row.category||'未分类', style:row.style||'全部', direction:numeric(row.direction ?? definition['建议方向']), definition};
  });
}

function withSupplementalResults(rows,directionRows=[],availableRows=[],direction=1){
 const oriented=new Map(directionRows.filter(row=>row.direction===direction).map(row=>[row.dataset+'|'+row.key,row]));
 const available=new Map(availableRows.map(row=>[row.dataset+'|'+row.key,row]));
 return rows.map(row=>{
  const dataset=DATASETS.find(item=>item.pool===row.pool&&item.style===row.style),id=dataset?.id+'|'+row.key;
  const directional=oriented.get(id),patch=directional||available.get(id);
  return patch?{...row,...patch,...patch.available_period?.summary,name:row.name,category:row.category,definition:row.definition,pool:row.pool,style:row.style,bidirectional:!!directional,original_direction:row.direction}:row;
 });
}

function csvCell(value) {
  const text=value==null?'':String(value);
  const safe=typeof value==='string' && /^[=+\-@\t\r]/.test(text) ? "'"+text : text;
  return '"'+safe.replace(/"/g,'""')+'"';
}

export async function mountResearch(ctx={}) {
  const app=document.getElementById('app');
  app.innerHTML='<section class="research-page"><div class="panel empty" role="status">正在读取单因子研究结果…</div></section>';
  const host=app.firstElementChild;
  let registry, payload,directionPayload,availablePayload,amplitudes;
  const initialDataset=DATASETS.find(item=>item.id===(ctx.researchDataset||rememberedResearch?.dataset))||DATASETS[0];
  const peer=!!initialDataset.peer;
  const mixed=!!initialDataset.mixed;
  const published=peer||mixed;
  const returnTreatment=!published&&(ctx.treatment||treatment())==='raw'?'raw':'adjusted';
  try {
    if(published){
      const url=mixed?`data/pooled_pure_factors_20261123/${initialDataset.id}.json`:'data/pure_style_factors_20261119/catalog.json';
      const amplitudeUrl=mixed?'data/pooled_pure_factors_20261123/'+initialDataset.id+'_amplitude.json':'data/pure_style_factors_20261119/weekly_amplitude.json';
      const [source,extra]=await Promise.all([readJSON(url,{retain:true}),readJSON(amplitudeUrl,{retain:true})]);
      registry={...source.registry,factors:source.registry.factors.map(f=>({...f}))};
      payload={...source,rows:source.rows.slice()};directionPayload={rows:[]};availablePayload={rows:[]};
      if(extra){
        amplitudes=extra;
        for(const factor of amplitudes.factors){
          const existing=registry.factors.find(item=>item['因子']===factor.key);
          if(existing)existing.aliases=[...new Set([...(existing.aliases||[]),...factor.aliases])];
          else registry.factors.push(factor);
        }
        payload.rows.push(...amplitudes.rows);
      }
    }else{
      ({registry,payload,directionPayload,availablePayload}=await readJSON('pro-data/factors/'+returnTreatment+'.json',{retain:true}));
    }
    if(!Array.isArray(payload.rows)||!payload.metadata) throw Error('因子数据格式不完整，请检查本次检验结果。');
    if(payload.rows.some(row=>!/^factor_\d+$/.test(row.key))||(registry.factors||[]).some(row=>!/^factor_\d+$/.test(row['因子']||row.key))) throw Error('因子展示数据正在更新，请稍后刷新。');
  } catch(error) {
    if(host.isConnected)showFailure(host,error,()=>mountResearch(ctx));
    return;
  }
  if(!host.isConnected) return;
  const baseData=normalizeRows(payload.rows,registry),data=withSupplementalResults(baseData,directionPayload.rows,availablePayload.rows,!ctx.researchDataset&&rememberedResearch?.dualDirection===-1?-1:1);
  const meta={...payload.metadata,selection:(payload.metadata.selection||'').replace('无方向因子仅检验IC，不生成定向组合。','双向因子分别提供高值和低值组合，可在主表切换。')};
  const categories=Object.keys(registry.categories||{});
  const state={dataset:initialDataset.id, pool:initialDataset.pool, style:initialDataset.style, category:'全部分类', scoringOnly:mixed&&!!ctx.researchScoringOnly, query:ctx.researchQuery||'', sort:'score', direction:'desc', page:1, more:false, expanded:null,dualDirection:1};
  if(!ctx.researchDataset&&rememberedResearch)Object.assign(state,rememberedResearch);
  let filtered=[];
  host.innerHTML=`<div class="portal-module-heading"><div><h2>因子研究与回测</h2><p>检验单因子分组表现，比较多因子组合的历史绩效</p></div>
    <div class="pro-sections" role="group" aria-label="因子展示范围"><button type="button" data-library="base" class="active" aria-pressed="true">全部因子 · ${registry.factors.length}项</button><button type="button" data-library="active" aria-pressed="false">现行评分因子 · 3项</button></div></div>
    <section class="panel research-results" id="active-score-research" hidden><div class="research-filter-line"><span class="research-filter-label">样本</span><div class="research-chips">${['利率型','信用型','一级债基'].map(k=>`<button type="button" data-score-group="${k}">${k==='一级债基'?k:'纯债'+k.slice(0,-1)}</button>`).join('')}</div></div><div data-scoring-result></div></section>
    <div id="base-factor-library"><section class="panel research-filters" aria-label="因子筛选">
      <div class="research-filter-line"><span class="research-filter-label">同类划分</span><div class="research-chips research-benchmark-options" role="group" aria-label="比较基准">${[['style','按持仓风格','纯债利率 / 纯债信用'],['type','按产品类型','中长期纯债 / 短债 / 一级债基']].map(([key,label,groups])=>`<button type="button" data-benchmark="${key}" class="${(peer?key==='style':key==='type')?'active':''}" aria-pressed="${peer?key==='style':key==='type'}">${label}<small>${groups}</small></button>`).join('')}</div></div>
      <div class="research-filter-line"><span class="research-filter-label">基金范围</span><div class="research-chips" id="research-datasets" role="group" aria-label="基金范围">${DATASETS.filter(d=>Boolean(d.peer)===peer).map(d=>`<button type="button" data-dataset="${d.id}">${d.label}</button>`).join('')}</div></div>
      <div class="research-filter-line research-category-line"><span class="research-filter-label">因子分类</span><div class="research-chips" id="research-categories"></div></div>
      <div class="research-controls"><label title="调整版将绝对周收益超过10%的观测替换为同期同类正常周收益均值，重算预测与组合表现。">收益口径 <select id="research-return-treatment"><option value="adjusted" ${returnTreatment==='adjusted'?'selected':''}>异常周调整</option><option value="raw" ${returnTreatment==='raw'?'selected':''}>原始观测</option></select></label><label class="research-search"><span class="sr-only">搜索因子</span><input id="research-search" type="search" autocomplete="off" placeholder="搜索因子名称、编号或规格，例如：夏普、12个月、周采样"></label><div class="research-sort"><label for="research-sort">排序</label><select id="research-sort">${COLUMNS.map(column=>`<option value="${column.key}">${esc(column.label)}</option>`).join('')}</select><button id="research-direction" type="button" title="切换排序方向">降序 ↓</button></div></div>
    </section>
    <section class="panel research-results" aria-label="因子检验结果">
      <div class="research-toolbar"><div><h3 id="research-title"></h3><p id="research-count" role="status" aria-live="polite"></p></div><div class="research-actions"><label class="research-dual-choice" title="β、上行波动等双向因子分别检验高值组和低值组。此选项切换它们的选基方向，其他因子不变。">双向因子 <select id="research-dual-direction" aria-label="双向因子的选基方向"><option value="1">高值优先</option><option value="-1">低值优先</option></select></label><button type="button" id="research-combine">多因子组合</button><label class="research-more"><input id="research-more" type="checkbox">辅助指标</label><button type="button" id="research-export">导出 CSV</button></div></div>
      <div id="research-summary" class="research-result-note"></div>
      <div class="research-data-meta"><span data-research-benchmark title="${esc(meta.benchmark||'')} ${esc(meta.benchmark_sampling||'')}"></span><span title="${esc(meta.portfolio_cutoff_reason||'')}">组合截至 ${esc(meta.portfolio_end||'—')}</span><span title="${esc(meta.monthly_method||'')}">自然月截至 ${esc(meta.monthly_end||'—')}</span><span id="research-portfolio-coverage"></span><span class="research-help" tabindex="0" title="数据条按当前分类固定尺度；组合与基准共用可比尺度。点击列头排序，点击因子名称展开年度明细。">?</span></div>
      <div id="research-table" class="research-table-wrap" tabindex="0" aria-label="因子结果表，可横向滚动"></div>
      <div id="research-pagination"></div>
      <div id="research-missing" class="research-missing"></div>
    </section>
    <section id="research-detail-host" class="panel research-detail-host" aria-label="单因子详细检验" hidden></section>
    <section id="research-builder" class="panel research-builder" aria-label="自定义多因子组合" hidden></section>
    <details class="panel research-method"><summary>检验设置</summary><div class="research-method-grid"><div><h4>预测目标</h4><p>${esc(meta.target||'未来12周收益与回撤')}</p><h4>预处理</h4><p>${esc(meta.preprocess||'')}</p></div><div><h4>检验区间</h4><p>${esc(meta.signal_start)} 至 ${esc(meta.signal_end)}</p><h4>收益预测综合分</h4><p>${SCORE_HELP}</p></div></div></details></div>`;
  window.bondWorkspace?.mountResearch();
  if(!mixed)mountScoringResearch(host,{metricScales,metricHTML},()=>state.pool==='一级债基'?'一级债基':state.style);
  const $=selector=>host.querySelector(selector);
  $('#research-return-treatment').onchange=e=>{try{localStorage.setItem('bond-factor-return-treatment',e.target.value)}catch{ctx.toast('本次选择仅在当前页面生效')}mountResearch({...ctx,treatment:e.target.value,researchDataset:state.dataset,researchQuery:state.query});};
  const openHolding=code=>{const fund=ctx.funds?.find(item=>item.id===code||item.code===code||(item.share_codes||[]).includes(code));if(fund)ctx.open?.(fund.id);else ctx.toast?.('该历史持仓未收录在当前基金目录中，可导出名单核对。');};
  $('#research-search').value=state.query;
  if(published){
    $('.research-method-grid > div:last-child p:last-child').textContent='在所选基金范围内，按选基方向对各因子的收益RankIC和RankICIR分别排位，各占50%。双向因子本次展示高值组。';
    $('#research-return-treatment').closest('label').replaceChildren(document.createTextNode('收益口径：异常周调整'));
    $('#research-dual-direction').closest('label').style.display='none';
    $('#research-combine').hidden=true;
    $('#research-search').placeholder='搜索因子，例如：累计超额、领先频率、截尾超额、稳健β';
    const line=document.createElement('div');line.className='research-filter-line';
    const quick=['累计超额收益率','领先频率','稳健β'];
    if(amplitudes)quick.splice(2,0,'周超额幅度');
    line.innerHTML='<span class="research-filter-label">常用因子</span><div class="research-chips">'+quick.map(q=>`<button type="button" data-quick-query="${q}">${q}</button>`).join('')+'</div>';
    $('.research-category-line').after(line);
  }
  const lab=createResearchLab({detailContainer:$('#research-detail-host'),builderContainer:$('#research-builder'),rows:data,datasets:DATASETS,initialDataset,returnTreatment,readOnly:true,onCountChange:count=>{$('#research-combine').textContent='多因子组合'+(count?'（'+count+'）':'');},onOpenFund:openHolding,toast:ctx.toast});
  $('#research-combine').hidden=true;

  const scoredGroups=new Map();
  function render() {
    rememberedResearch={...state};
    const cacheKey=state.dataset+'|'+state.dualDirection;
    if(!scoredGroups.has(cacheKey)){
       const allFactors=scoreFactors(data.filter(row=>row.pool===state.pool&&row.style===state.style));
       scoredGroups.set(cacheKey,{allFactors,groupScales:metricScales(allFactors)});
    }
    const {allFactors,groupScales}=scoredGroups.get(cacheKey);
    const group=state.scoringOnly?allFactors.filter(row=>SCORE_INPUTS.has(row.key)):allFactors;
    if(mixed)host.querySelectorAll('[data-library]').forEach(button=>{
      const active=(button.dataset.library==='active')===state.scoringOnly;
      button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
    });
    const dataset=DATASETS.find(item=>item.id===state.dataset);
    const query=state.query.trim().toLocaleLowerCase();
    filtered=sortFactors(group.filter(row=>(state.category==='全部分类'||row.category===state.category) && (!query||matchesFactor(row,query))),state.sort,state.direction);
    const pageCount=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
    state.page=Math.max(1,Math.min(state.page,pageCount));
    const columns=COLUMNS.filter(column=>!column.more||state.more).map(c=>!published?c:c.key==='score'?{...c,help:'在当前范围全部有可比结果的因子中，收益RankIC与RankICIR各占50%。双向因子展示高值组。'}:c.key==='monotonicity'?{...c,help:'按选基方向在当前范围内分十组；计算组号与各组未来12周平均超额收益的Spearman相关。'}:c);
    const shown=filtered.slice((state.page-1)*PAGE_SIZE,state.page*PAGE_SIZE);
    host.querySelectorAll('[data-dataset]').forEach(button=>{button.classList.toggle('active',button.dataset.dataset===state.dataset);button.setAttribute('aria-pressed',button.dataset.dataset===state.dataset);});
    $('#research-categories').innerHTML=['全部分类',...categories].map(category=>`<button type="button" data-category="${esc(category)}" class="${state.category===category?'active':''} ${category==='产品特征'?'research-product-category':''}" aria-pressed="${state.category===category}">${esc(category)}<span>${category==='全部分类'?group.length:group.filter(row=>row.category===category).length}</span></button>`).join('');
    $('[data-research-benchmark]').textContent=(mixed?'组合基准：':'基准：')+(mixed?'全部纯债':peer?dataset.label:dataset.pool)+'平均';
    $('#research-title').textContent=dataset.label+' · 因子表现';
    $('#research-count').textContent=`共 ${filtered.length} 项因子${filtered.length!==group.length?` / 当前分类 ${group.length} 项`:''} · ${filtered.filter(row=>row.score!==null).length} 项可评综合分`;
    $('#research-portfolio-coverage').textContent=group.length?`组合 ${filtered.filter(row=>numeric(row.long_annual)!==null).length}/${filtered.length} · 月胜率 ${filtered.filter(row=>numeric(row.monthly_excess_win)!==null).length}/${filtered.length}`:'';
    $('#research-summary').textContent=mixed?`按${peer?'纯债利率、纯债信用':'中长期纯债、短债'}分别计算因子分位与未来超额收益。合并排名后，每月选前30只等权持有。`:peer?`因子排名、未来12周超额收益和组合基准均按${dataset.style}同类比较。每月选取前10%等权持有。`:'';
    host.querySelectorAll('[data-quick-query]').forEach(b=>{const active=state.query===b.dataset.quickQuery;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    $('#research-sort').value=state.sort;
    $('#research-direction').textContent=state.direction==='desc'?'降序 ↓':'升序 ↑';
    $('#research-direction').setAttribute('aria-label',`当前${state.direction==='desc'?'降序':'升序'}，点击切换`);
    $('#research-sort').querySelectorAll('option').forEach(option=>{const column=COLUMNS.find(item=>item.key===option.value);option.disabled=!['score','name','category','direction'].includes(option.value)&&!group.some(row=>column?.type==='text'?Boolean(row[option.value]):numeric(row[option.value])!==null);});
    $('#research-table').innerHTML=group.length===0?`<div class="research-empty"><strong>${esc(state.pool)} · ${esc(state.style)}结果正在补算</strong><p>该分类尚未发布独立检验结果。可切换产品类型或投资风格查看已完成结果。</p></div>`:filtered.length===0?'<div class="research-empty"><strong>没有匹配的因子</strong><p>请调整因子分类或搜索关键词。</p></div>':`<table class="research-table" style="width:${columns.reduce((n,c)=>n+metricColumnWidth(c),0)}px"><colgroup>${columns.map(c=>`<col style="width:${metricColumnWidth(c)}px">`).join('')}</colgroup><thead><tr>${columns.map(column=>`<th class="research-col-${column.key}" scope="col" aria-sort="${state.sort===column.key?(state.direction==='asc'?'ascending':'descending'):'none'}"><button type="button" data-sort="${column.key}" title="${esc(column.help||`按${column.label}排序`)}"><span class="research-header-label">${metricHeaderLabel(column)}</span><span class="research-sort-arrow">${state.sort===column.key?(state.direction==='desc'?'↓':'↑'):'↕'}</span></button></th>`).join('')}</tr></thead><tbody>${shown.map(row=>`<tr class="research-data-row ${state.expanded===row.key?'is-expanded':''}">${columns.map(column=>{
      if(column.key==='name') return `<td class="research-col-name"><button class="research-factor-name" data-expand="${esc(row.key)}" aria-expanded="${state.expanded===row.key}"><span class="research-expand-arrow">${state.expanded===row.key?'▾':'+'}</span>${esc(row.name)}</button><small>${esc([row.displayId,row.specification].filter(Boolean).join(' · '))}</small>${row.bidirectional?`<span class="research-direction-badge">${row.direction===1?'高值组':'低值组'}</span>`:''}${row.available_period?`<span class="research-available-badge" title="收益风险采用最长连续可比区间：${esc(row.available_period.start)} 至 ${esc(row.available_period.end)}；IC仍全部有效信号。">可用区间</span>`:''}</td>`;
      if(column.key==='category') return `<td class="research-col-category"><span class="research-category">${categoryLabel(row.category)}</span></td>`;
      const value=metricHTML(row,column,groupScales,`${dataset.label}全部因子`);
      return `<td class="research-col-${column.key} ${column.key==='score'?'research-score-cell':''}"${column.key==='score'?` title="${esc(published&&numeric(row.score)!==null?column.help:scoreReason(row))}"`:''}>${value}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
    renderPagination($('#research-pagination'),{page:state.page,totalPages:pageCount,summary:filtered.length?`显示 ${(state.page-1)*PAGE_SIZE+1}–${Math.min(state.page*PAGE_SIZE,filtered.length)} / ${filtered.length} 项因子`:'暂无可展示结果',label:'因子结果分页',empty:!filtered.length,onChange:next=>{state.page=next;state.expanded=null;render();$('#research-table').scrollTop=0}});
    $('#research-export').disabled=!filtered.length;
    const missing=COLUMNS.filter(column=>column.more&&column.type!=='text'&&!group.some(row=>numeric(row[column.key])!==null));
    $('#research-missing').textContent=group.length && missing.length ? `暂无可用值：${missing.map(column=>column.label).join('、')}。` : '';
  }

  function openFactor(key){state.expanded=key;render();const row=data.find(item=>item.key===key&&item.pool===state.pool&&item.style===state.style);if(row)lab.selectFactor(row,DATASETS.find(item=>item.id===state.dataset));}
  function resetPage() {state.page=1;state.expanded=null;render();}
  host.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button) {
      const rowButton=event.target.closest('.research-data-row')?.querySelector('[data-expand]');
      if(rowButton && !window.getSelection()?.toString())openFactor(rowButton.dataset.expand);
      return;
    }
    if(!button||!host.contains(button))return;
    if(mixed&&button.dataset.library){
      state.scoringOnly=button.dataset.library==='active';state.query='';state.category='全部分类';
      $('#research-search').value='';$('#research-detail-host').hidden=true;resetPage();
    }
    else if(button.dataset.benchmark){const useStyle=button.dataset.benchmark==='style';if(useStyle!==peer)mountResearch({...ctx,researchQuery:state.query,researchScoringOnly:state.scoringOnly,researchDataset:mixed?(useStyle?'pure_mix_style':'pure_mix_type'):(useStyle?'pure_rate':'long_all')});}
    else if(button.dataset.dataset){const dataset=DATASETS.find(item=>item.id===button.dataset.dataset);if(dataset){if(!!dataset.mixed!==mixed){mountResearch({...ctx,researchDataset:dataset.id,researchQuery:state.query});return;}state.dataset=dataset.id;state.pool=dataset.pool;state.style=dataset.style;lab.setDataset(dataset);resetPage();}}
    else if(button.dataset.quickQuery){state.query=state.query===button.dataset.quickQuery?'':button.dataset.quickQuery;state.category='全部分类';$('#research-search').value=state.query;resetPage();}
    else if(button.dataset.category){state.category=button.dataset.category;resetPage();}
    else if(button.dataset.sort){state.direction=state.sort===button.dataset.sort?(state.direction==='desc'?'asc':'desc'):(COLUMNS.find(column=>column.key===button.dataset.sort)?.type==='text'?'asc':'desc');state.sort=button.dataset.sort;resetPage();}
    else if(button.dataset.expand)openFactor(button.dataset.expand);
  });
  $('#research-search').addEventListener('input',event=>{state.query=event.target.value;resetPage();});
  $('#research-sort').addEventListener('change',event=>{state.sort=event.target.value;state.direction=COLUMNS.find(column=>column.key===state.sort)?.type==='text'?'asc':'desc';resetPage();});
  $('#research-direction').addEventListener('click',()=>{state.direction=state.direction==='desc'?'asc':'desc';resetPage();});
  $('#research-more').addEventListener('change',event=>{state.more=event.target.checked;render();});
  $('#research-dual-direction')?.addEventListener('change',event=>{
    state.dualDirection=+event.target.value;
    data.splice(0,data.length,...withSupplementalResults(baseData,directionPayload.rows,availablePayload.rows,state.dualDirection));
    const key=state.expanded;render();if(key)openFactor(key);
  });
  $('#research-export').addEventListener('click',()=>{
    const headers=['产品类型','投资风格','因子编号','窗口说明','估计窗口（月）','估计采样','选基方向','绩效区间口径',...COLUMNS.map(column=>(column.exportLabel||column.label)+(column.format===percent?'（小数原值）':'')),'组合区间起始','组合区间结束','组合缺口期数','跑赢自然月数','可比自然月数','缺失自然月数','首尾不完整自然月数','首个有效月起点','末个有效月终点','跑赢持有期数','可比持有期数'];
    const lines=[headers,...filtered.map(row=>[row.pool,row.style,row.displayId,row.windowLabel,row.windowMonths>0?row.windowMonths:'',row.frequency,row.direction===-1?'低值优先':'高值优先',row.available_period?'最长连续可比区间':'全期',...COLUMNS.map(column=>row[column.key]??''),row.start,row.end,row.gap_periods,row.monthly_win_n,row.monthly_comparable_n,row.monthly_gap_n,row.monthly_incomplete_n,row.monthly_start,row.monthly_end,row.holding_win_n,row.holding_comparable_n])];
    const csv='\uFEFF'+lines.map(line=>line.map(csvCell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=`单因子检验_${mixed?(peer?'持仓风格_':'产品类型_'):''}${state.pool}_${state.style}_${state.category}.csv`;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    ctx.toast?.(`已导出当前筛选的 ${filtered.length} 项因子（按当前顺序；收益率采用小数原值）`);
  });
  $('#research-search').value=state.query;$('#research-more').checked=state.more;
  if(!published)$('#research-dual-direction').value=String(state.dualDirection||1);
  render();
  if(state.expanded)openFactor(state.expanded);
  return {refresh:render};
}
