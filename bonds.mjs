import {safe,percent} from './tracking-display.mjs';
import {metric} from './workspace.mjs';

const kinds={
    government:['国债','#347aa5'],local_government:['地方政府债','#9bbbd0'],financial:['金融债','#369491'],
    corporate:['企业债','#9987b8'],short_financing:['短期融资券','#d2a348'],medium_notes:['中期票据','#d48764'],
    convertible:['可转债','#b47f9e'],ncd:['同业存单','#84a76f'],bank_notes:['央行票据','#bbc7d0'],
    other_bond:['其他债券','#8897a6'],unclassified:['未分项','#c6cfd7']
};
function quarterChart(periods,selected,active) {
    const width=780, height=228, left=38, right=8, top=13, base=193;
    const peak=Math.max(1,...periods.map(q=>q.total??0));
    const ceiling=Math.ceil(peak*4-1e-8)/4;
    const scale=(base-top)/ceiling, step=(width-left-right)/periods.length;
    const bar=Math.min(40,step*.60);
    const axis=[];
    const tickStep=ceiling>2?.5*Math.ceil(ceiling/2):.5;
    for(let tick=0;tick<=ceiling+1e-8;tick+=tickStep){
        const y=base-tick*scale;
        axis.push(`<line x1="${left}" x2="${width-right}" y1="${y}" y2="${y}" stroke="${tick===1?'#9aaebb':'#e4ecf1'}" ${tick===1?'stroke-dasharray="4 4"':''}/><text class="pw-axis" x="${left-5}" y="${y+4}" text-anchor="end">${Math.round(tick*100)}%</text>`);
    }
    const columns=periods.map((q,i)=>{
        const center=left+step*(i+.5), current=q.date===selected;
        const short=q.date.slice(2,4)+'Q'+Math.ceil(+q.date.slice(5,7)/3);
        let y=base;
        const blocks=active.filter(k=>q.parts[k]>0).map(k=>{
            const h=q.parts[k]*scale;y-=h;
            return `<rect x="${center-bar/2}" y="${y}" width="${bar}" height="${h}" fill="${kinds[k][1]}"><title>${q.date} · ${kinds[k][0]} ${percent(q.parts[k])}</title></rect>`;
        }).join('');
        return `<g data-quarter="${q.date}" role="button" tabindex="0" aria-pressed="${current}" aria-label="${q.date}，债券敞口 ${percent(q.total)}，持仓权重覆盖 ${percent(q.cover)}">
        <title>${q.date} · 债券敞口 ${percent(q.total)} · 权重覆盖 ${percent(q.cover)}</title>
        <rect class="pw-quarter-hit" x="${center-step*.47}" y="3" width="${step*.94}" height="${height-5}" rx="3" fill="transparent"/>
        ${blocks}<text class="pw-quarter-axis" x="${center}" y="${base+21}" text-anchor="middle">${short}</text>
        ${current?`<rect x="${center-bar/2}" y="${height-4}" width="${bar}" height="2" fill="#347fa8"/>`:''}</g>`;
    }).join('');
    const index=periods.findIndex(q=>q.date===selected);
    return `<svg class="pw-quarter-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="各季度债券配置，占组合净资产">
    <rect x="${left+step*(index+.03)}" y="3" width="${step*.94}" height="${height-5}" rx="3" fill="#eff6fa"/>
    ${axis.join('')}${columns}</svg>`;
}
export function bondQuarters(fund,cutoff){
    const nav=new Map();
    for(const a of fund.assets||[]) if(!a.conflict && a.pub && a.pub<=cutoff && a.net_asset>0)nav.set(a.period_end,a.net_asset);
    for(const a of fund.detail_v3?.allocation||[]) if(a.info_date && a.info_date<=cutoff && a.net_asset>0)nav.set(a.datetime,a.net_asset);
    const result=new Map();
    for(const q of fund.profile_extra?.bond_history||[]){
        const base=nav.get(q.date);
        if(!base || q.conflict || !(q.total>0) || q.date>cutoff)continue;
        const total=q.total/base, parts={},policy=q.amounts?.policy_financial_bonds;
        let listed=0;
        for(const k of Object.keys(kinds))if(Number.isFinite(q.amounts?.[k])){parts[k]=q.amounts[k]/base;listed+=parts[k];}
        if(listed>total+1e-6)continue;
        parts.unclassified=Math.max(0,total-listed);
        result.set(q.date,{total,parts,policy:Number.isFinite(policy)?policy/base:null});
    }
    return result;
}
async function securities(rows,cutoff){
  const start=(Number(cutoff.slice(0,4))-4)+'-01-01';
  return new Map(rows.map(({fund})=>{
    const out={};
    for(const [day,records] of Object.entries(fund.publicHoldings||{})){
      if(day<start||day>cutoff)continue;
      const bonds={};
      for(const [code,[symbol,weight,date]] of Object.entries(records)){
        if(date&&date<=cutoff)bonds[code]=[symbol,weight];
      }
      if(Object.keys(bonds).length)out[day]=bonds;
    }
    return [fund.code,out];
  }));
}
export function aggregate(rows, reports, bonds, date) {
    let cover=0,total=0,policy=null,securityCover=0;
    const parts={}, names=new Map();
    for(const {fund,weight} of rows){
        const r=reports.get(fund.id)?.get(date);
        if(r){cover+=weight;total+=weight*r.total;
            for(const [k,v] of Object.entries(r.parts))parts[k]=(parts[k]??0)+weight*v;
            if(r.policy!==null)policy=(policy??0)+weight*r.policy;
        }
        const sec=Object.entries(bonds.get(fund.code)?.[date]||{});
        if(sec.length)securityCover+=weight;
        for(const [code,[name,v]] of sec){
            const b=names.get(code)||{code,name,owners:[],value:0};
            b.owners.push({fund,weight,v});b.value+=weight*v;names.set(code,b);
        }
    }
    return {date,cover,total:cover?total:null,parts,policy,securityCover,bonds:[...names.values()].sort((a,b)=>b.value-a.value||a.code.localeCompare(b.code))};
}
function bondList(title,items,error){
    return `<article class="pw-security-list"><header><h4>${title}</h4><span>${items.length} 只</span></header><div class="pw-security-scroll" tabindex="0" aria-label="${title}明细">${items.map((b,i)=>`<details><summary><span class="pw-security-rank">${i+1}</span><span class="pw-security-name" title="${safe(b.name)}">${safe(b.name)}</span><small class="pw-security-code">${safe(b.code)}</small><small class="pw-security-owners">${b.owners.length} 只基金</small><b>${percent(b.value)}</b></summary><ul>${b.owners.map(o=>`<li><span>${safe(o.fund.name)}</span><b>${percent(o.weight*o.v)}</b></li>`).join('')}</ul></details>`).join('')||`<p class="pw-muted">${safe(error)}</p>`}</div></article>`;
}
export async function mountBonds(host,rows,cutoff,selection) {
    const reports=new Map(rows.map(({fund})=>[fund.id,bondQuarters(fund,cutoff)]));
    let bonds=new Map(),error='';
    try{bonds=await securities(rows,cutoff);}catch(e){error=e.message;}
    if(!host.isConnected)return;
    const dates=[...new Set([...reports.values()].flatMap(x=>[...x.keys()]).concat([...bonds.values()].flatMap(x=>Object.keys(x))))].sort().slice(-12);
    if(!dates.length){host.textContent=error||'当前持仓暂无可展示的季度披露。';return;}
    const periods=dates.map(date=>aggregate(rows,reports,bonds,date));
    function draw(){
        let q=periods.find(x=>x.date===selection.date)||periods.at(-1);
        const active=Object.keys(kinds).filter(k=>periods.some(x=>x.parts[k]>1e-6));
        const shared=q.bonds.filter(b=>b.owners.length>1);
        const top=q.bonds.slice(0,5);
        const topWeight=top.length?top.reduce((s,b)=>s+b.value,0):null;
        host.innerHTML=`<div class="pw-blockhead"><h3>券种与重仓券</h3><label>报告期 <select data-report-quarter>${[...dates].reverse().map(d=>`<option ${d===q.date?'selected':''}>${d}</option>`).join('')}</select></label></div>
        <div class="pw-stats">${metric('已披露债券敞口',percent(q.total),'占组合净资产')}${metric('金融债敞口',percent(q.parts.financial),'含政策性金融债')}${metric('前五大披露重仓券占比',percent(topWeight),'占组合净资产')}${metric('券种数据覆盖',percent(q.cover),'按持仓权重')}</div>
        <div class="pw-bondgrid"><div><div class="pw-minititle">季度配置变化 <small>虚线为净资产的 100%</small></div>
        <div class="pw-quarter-scroll">${quarterChart(periods,q.date,active)}</div><div class="pw-legend">${active.map(k=>`<span><i style="background:${kinds[k][1]}"></i>${kinds[k][0]}</span>`).join('')}</div></div><div><div class="pw-minititle">本期券种配置 <small>占组合净资产</small></div>${Object.entries(q.parts).filter(([,v])=>v>1e-6).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="pw-bondrow"><span><i style="background:${kinds[k][1]}"></i>${kinds[k][0]}</span><span class="pw-track"><i style="background:${kinds[k][1]};width:${100*v/Math.max(q.total,1)}%"></i></span><b>${percent(v)}</b></div>${k==='financial'&&q.policy!==null?`<p class="pw-subrow">其中，政策性金融债 <b>${percent(q.policy)}</b></p>`:''}`).join('')||'<p class="pw-muted">本期缺少券种披露。</p>'}</div></div>
        <div class="pw-blockhead"><h4>组合披露重仓券</h4><small>占组合净资产 · 披露覆盖 ${percent(q.securityCover)}</small></div>
        <div class="pw-security-lists">${bondList('前五大重仓券',top,error||'本期暂无披露')}${bondList('共同持有',shared,error||(q.bonds.length?'本期披露券中无共同持有':'本期暂无披露'))}${bondList('全部披露',q.bonds,error||'本期暂无披露')}</div>`;
        host.querySelector('select').onchange=e=>{selection.date=e.target.value;draw();};
        for(const b of host.querySelectorAll('[data-quarter]')){
            b.onclick=()=>{selection.date=b.dataset.quarter;draw();};
            b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();const date=b.dataset.quarter;b.onclick();host.querySelector('[data-quarter="'+date+'"]').focus();}};
        }
    }
    draw();
}
