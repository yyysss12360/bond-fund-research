import {evidence} from './scoring-evidence.js';
const definitions={
  L:['前30%周领先频率','过去12个月，基金周收益进入同类前30%的周数占比，门槛并列计入。','收益分 P · 50%'],
  A:['截尾周超额均值','基金周收益减去当周同类平均，两端各剔除10%的观测，对其余周超额收益取均值。','收益分 P · 50%'],
  huber:['稳健β','过去12个月，将基金周收益对同类平均周收益作含截距的Huber回归，取斜率衡量市场敏感度。','综合分 R · 同类回归调整']
};
const valid=v=>typeof v==='number'&&Number.isFinite(v);
const pct=v=>valid(v)?(100*v).toFixed(2)+'%':'—';
const decimals=v=>valid(v)?v.toFixed(3):'—';
const columns=[
 {key:'name',label:'因子名称'}, {key:'role',label:'评分用途'}, {key:'target',label:'预测目标'},
 {key:'RankIC',label:'RankIC',format:pct}, {key:'RankICIR',label:'RankICIR',format:decimals},
 {key:'monotonicity',label:'十组单调性',format:decimals},
 {key:'group_spread_bp',label:'最高组 − 最低组（bp）',format:v=>valid(v)?v.toFixed(2):'—'}
];
function table(head,rows){
  return '<div style="overflow-x:auto"><table style="width:100%;font-variant-numeric:tabular-nums"><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function fundResults(style,view,{metricScales,metricHTML}){
 const rows=evidence.summary.filter(r=>r.style===style).map(r=>({
  ...r,name:definitions[r.key][0],role:definitions[r.key][2],target:r.key==='huber'?'最大回撤幅度':'同类超额收益',
  RankIC:r.rankic,RankICIR:r.rankicir,group_spread_bp:valid(r.high_low)?r.high_low*10000:null
 }));
 const scales=metricScales(rows);
 const by=columns.find(c=>c.key===view.sort);
 if(by)rows.sort((a,b)=>{
  if(by.format&&(!valid(a[by.key])||!valid(b[by.key])))return Number(valid(b[by.key]))-Number(valid(a[by.key]));
  const delta=by.format?a[by.key]-b[by.key]:a[by.key].localeCompare(b[by.key],'zh-CN');
  return view.desc?-delta:delta;
 });
 const header=columns.map(c=>{
  const selected=c.key===view.sort;
  return `<th scope="col" aria-sort="${selected?(view.desc?'descending':'ascending'):'none'}"><button type="button" data-score-sort="${c.key}"><span class="research-header-label">${c.label}</span><span class="research-sort-arrow">${selected?(view.desc?'↓':'↑'):'↕'}</span></button></th>`;
 }).join('');
 const body=rows.map(r=>{
  const open=view.expanded===r.key;
  const metrics=columns.filter(c=>c.format).map(c=>`<td>${metricHTML(r,c,scales,'纯债'+style.slice(0,-1)+' · 现行评分因子')}</td>`).join('');
  const detail=open?`<tr class="research-detail-row"><td colspan="${columns.length}"><div class="scoring-factor-detail"><h4>${r.name} · 定义与分组</h4><p>${definitions[r.key][1]}</p><p>G1 为最低组，G10 为最高组。表中为各组随后约三个月的平均${r.target}。</p>${table(r.group_values.map((_,i)=>'G'+(i+1)),[r.group_values.map(pct)])}</div></td></tr>`:'';
  return `<tr class="research-data-row${open?' is-expanded':''}" data-score-row="${r.key}"><td class="research-col-name"><button type="button" class="research-factor-name" data-score-expand="${r.key}" aria-expanded="${open}"><span class="research-expand-arrow">${open?'▾':'+'}</span>${r.name}</button></td><td><span class="research-category">${r.role}</span></td><td>${r.target}</td>${metrics}</tr>${detail}`;
 }).join('');
 return `<h3>纯债${style.slice(0,-1)} · 现行评分因子</h3><p>2022年1月至2026年6月，共54个月末信号。领先频率和截尾超额检验未来同类超额收益，稳健β检验未来最大回撤。未来收益采用异常周调整口径。</p><div class="research-table-wrap scoring-table-wrap" tabindex="0" aria-label="现行评分因子结果"><table class="research-table scoring-factor-table"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function primaryResults(){
 const {curve,metrics}=evidence.primary, colors=['#bd213d','#b87536','#637589'],labels=['综合分 R','收益分 P','一级债基同类平均'];
 const lo=Math.min(1,...curve.flatMap(row=>row.slice(1))),hi=Math.max(...curve.flatMap(row=>row.slice(1)));
 const y=v=>158-(v-lo)/(hi-lo)*140;
 const svg='<svg viewBox="0 0 900 185" style="width:100%;max-height:320px" role="img" aria-label="一级债基两种评分组合与同类平均的累计净值">'+[0,.5,1].map(fr=>{const v=lo+fr*(hi-lo);return '<path d="M 42 '+y(v)+' H 884" stroke="#e4e9ee"/><text x="2" y="'+(y(v)+4)+'" font-size="12">'+v.toFixed(2)+'</text>';}).join('')+labels.map((_,j)=>'<polyline fill="none" stroke="'+colors[j]+'" stroke-width="2" points="'+curve.map((r,i)=>(42+i/(curve.length-1)*842).toFixed(1)+','+y(r[j+1]).toFixed(1)).join(' ')+'"/>').join('')+'<text x="42" y="180">'+curve[0][0]+'</text><text x="884" y="180" text-anchor="end">'+curve.at(-1)[0]+'</text></svg>';
 return '<h3>一级债基 · 同类内整体排名</h3><p>2021年12月31日至2026年11月6日 · 过去12个月评分，每月各选30只等权持有，按周与同类平均比较，额外交易成本为0。</p>'+svg+'<p>'+labels.map((s,j)=>'<span style="color:'+colors[j]+';margin-right:20px">━ '+s+'</span>').join('')+'</p>'+table(['组合','年化收益','年化波动','夏普','最大回撤'],metrics.map((m,i)=>[labels[i],pct(m[0]),pct(m[1]),m[2].toFixed(2),pct(m[3])]))+'<p>按研究时点的基金目录回看，保留实际周净值极值。综合分在一级债基内部调整稳健β，再按残差排名。</p>';
}
export function mountScoringResearch(host,metrics,baseGroup){
 const panel=host.querySelector('#active-score-research'),scope=panel.querySelector('[data-scoring-result]');
 const view={group:'利率型',sort:null,desc:true,expanded:null};
 function draw(){scope.innerHTML=view.group==='一级债基'?primaryResults():fundResults(view.group,view,metrics);}
 function select(key){
   view.group=key;view.expanded=null;
   panel.querySelectorAll('[data-score-group]').forEach(b=>{b.classList.toggle('active',b.dataset.scoreGroup===key);b.setAttribute('aria-pressed',String(b.dataset.scoreGroup===key));});
   draw();
 }
 scope.onclick=e=>{
   const sort=e.target.closest('[data-score-sort]'),row=e.target.closest('[data-score-row]');
   if(sort){
    const key=sort.dataset.scoreSort;
    view.desc=view.sort===key?!view.desc:Boolean(columns.find(c=>c.key===key).format);
    view.sort=key;draw();scope.querySelector(`[data-score-sort="${key}"]`).focus({preventScroll:true});
   }else if(row&&!window.getSelection()?.toString()){
    const key=row.dataset.scoreRow;view.expanded=view.expanded===key?null:key;
    draw();scope.querySelector(`[data-score-expand="${key}"]`).focus({preventScroll:true});
   }
 };
 panel.querySelectorAll('[data-score-group]').forEach(b=>b.onclick=()=>select(b.dataset.scoreGroup));
 const base=host.querySelector('#base-factor-library');
 host.querySelectorAll('[data-library]').forEach(b=>b.onclick=()=>{
   const active=b.dataset.library==='active';
   base.hidden=active;panel.hidden=!active;
   if(active){const current=baseGroup();select(['利率型','信用型','一级债基'].includes(current)?current:view.group);}
   for(const item of host.querySelectorAll('[data-library]')){item.classList.toggle('active',item===b);item.setAttribute('aria-pressed',String(item===b));}
 });
}


