import {safe, percent, number, pp, contributions} from './tracking-display.mjs';
import {scoreKinds, bindScoreTracking} from './portfolio-score-tracking.mjs';
import {observations} from './holding-analysis.mjs';

const valid = Number.isFinite;
export const signed = (v,d=2) => valid(v) ? (v>0?'+':'')+number(v,d) : '—';
export function metric(label, value, note='') {
    return `<div class="pw-metric"><span>${safe(label)}</span><strong>${safe(value)}</strong>${note?`<small>${safe(note)}</small>`:''}</div>`;
}
function bar(value, maximum) {
    if (!valid(value)) return '<span class="pw-missing">—</span>';
    const size=maximum?50*Math.abs(value)/maximum:0;
    return `<span class="pw-bar" aria-hidden="true"><i class="${value<0?'minus':'plus'}" style="width:${size}%"></i></span>`;
}
export function amounts(rows,p,full=p) {
    if(!p?.path?.length||!p.contributions?.length)return [];
    const holdings=new Map(rows.map(r=>[r.fund.id,r]));
    const first=full.path.find(point=>point.date===p.start);
    return p.contributions.map(r=>{
        const holding=holdings.get(r.id), obs=observations(holding.fund);
        const ref=obs.find(x=>x.date===full.start)?.peer;
        const a=obs.find(x=>x.date===p.start)?.peer, b=obs.find(x=>x.date===p.end)?.peer;
        // Portfolio and benchmark drift independently between the initial date and the slider start.
        const benchWeight=ref>0&&a>0&&first?.benchmark>0?holding.weight*(a/ref)*full.path[0].benchmark/first.benchmark:null;
        return {...r,excess:valid(benchWeight)&&b>0?r.contribution-benchWeight*(b/a-1):null};
    });
}
function contributionRail(value, domain, marker=null) {
    if(!valid(value))return '<span class="pw-missing">—</span>';
    const [lo,hi]=domain, position=n=>100*(n-lo)/(hi-lo||1);
    const zero=position(0), end=position(value);
    return `<i class="pw-meter" aria-hidden="true"><i class="${value<0?'negative':''}" style="left:${Math.min(zero,end)}%;width:${Math.abs(end-zero)}%"></i>${lo<0?`<em style="left:${zero}%"></em>`:''}${valid(marker)?`<em style="left:${position(marker)}%"></em>`:''}</i>`;
}
export function renderAttribution(host,rows,p,full){
    const expanded=host.querySelector('.attribution-detail')?.open??true;
    const data=amounts(rows,p,full);
    if(!data.length){host.innerHTML='<p class="pa-note">所选区间缺少共同周净值。</p>';return;}
    const order=[...data].sort((a,b)=>Math.abs(b.contribution)-Math.abs(a.contribution)||a.id.localeCompare(b.id));
    const shown=order.slice(0,8),model={...p,contributions:order};
    const fields=['contribution','excess','risk'];
    const sums=p.rawMetrics;
    const domains=fields.map(key=>{
        const values=shown.map(r=>r[key]).filter(valid);
        if(key==='excess'){
            const extent=Math.max(0,...values.map(Math.abs))||1;
            return [-extent,extent];
        }
        if(key==='risk')values.push(...shown.map(r=>r.weight));
        return [Math.min(0,...values),Math.max(0,...values)];
    });
    const heads=[['收益贡献','组合区间收益',sums?.ret],['超额贡献','组合区间超额',valid(sums?.ret)&&valid(p.benchmarkMetrics?.ret)?sums.ret-p.benchmarkMetrics.ret:null],['波动贡献占比','组合年化波动',sums?.vol]];
    host.innerHTML=`<div class="attr-period">${safe(p.start)} — ${safe(p.end)}<span>${p.n} 个共同周</span></div>
    <div class="pw-contrib-scroll"><table class="pw-contrib-grid" aria-label="同一持仓的收益、超额与波动贡献"><thead><tr><th>持仓基金<small>${data.length>8?'按收益贡献绝对值列前 8 只':'按收益贡献绝对值排序'}</small></th>${heads.map(([title,label,v])=>`<th>${title}<small>${label} <b>${percent(v)}</b></small></th>`).join('')}</tr></thead>
    <tbody>${shown.map(r=>`<tr><th><button class="pa-fund-link" data-attr-fund="${safe(r.id)}">${safe(r.name)}</button><span data-rank-badge></span></th>${fields.map((key,i)=>`<td class="pw-metric-${key}"><div>${contributionRail(r[key],domains[i],key==='risk'?r.weight:null)}<strong>${key==='risk'?percent(r[key]):pp(r[key])}</strong></div></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <details class="attribution-detail" ${expanded?'open':''}><summary>贡献明细 <small>${data.length} 只基金</small></summary>${contributions(model,true)}</details>`;
    const detail=host.querySelector('.attr-table table');
    detail.tHead.rows[0].cells[4].insertAdjacentHTML('afterend','<th scope="col">组合超额贡献</th>');
    const badges=host.querySelectorAll('[data-rank-badge]');
    order.forEach((r,i)=>{
        const row=detail.tBodies[0].rows[i];
        row.cells[4].insertAdjacentHTML('afterend','<td class="pw-excess-cell">'+pp(r.excess)+'</td>');
        if(badges[i])badges[i].replaceWith(row.cells[1].firstElementChild.cloneNode(true));
    });
}
export function scoreChartHistory(history){
    const hasScore=i=>Object.values(history.series).some(s=>valid(s[i]?.[1]));
    const first=history.dates.findIndex((_,i)=>hasScore(i)),last=history.dates.findLastIndex((_,i)=>hasScore(i));
    const trim=values=>first<0?[]:values.slice(first,last+1);
    return {...history,dates:trim(history.dates),series:Object.fromEntries(Object.entries(history.series).map(([key,v])=>[key,trim(v)]))};
}
export function mountScoreChart(host,history){
    const h=scoreChartHistory(history), dates=h.dates;
    if(!dates.length){host.textContent='暂无评分历史';return;}
    const latest=dates.at(-1),start=Date.parse(dates[0]),span=Date.parse(latest)-start;
    host.innerHTML=`<div class="pa-tracking-plot" data-score-points="${safe(JSON.stringify(h.series))}"><div class="pa-tracking-legend">${Object.values(scoreKinds).map(k=>`<span style="--tracking-color:${k.color}">${k.label}</span>`).join('')}</div><div class="pw-score-canvas"></div><div class="pa-tracking-readout" aria-live="polite"></div></div>`;
    const canvas=host.querySelector('.pw-score-canvas');
    const draw=()=>{
        const w=Math.round(canvas.clientWidth),ht=Math.round(canvas.clientHeight);
        if(w<60||ht<50)return;
        const left=32,right=w-12,top=12,bottom=ht-26;
        const x=date=>left+(Date.parse(date)-start)/(span||1)*(right-left), y=v=>bottom-(bottom-top)*v/100;
        const lines=Object.entries(scoreKinds).map(([key,kind])=>{
            let pen=false,path='',dots='';
            for(const [date,v] of h.series[key]){
                if(!valid(v)){pen=false;continue;}
                const px=x(date).toFixed(2),py=y(v).toFixed(2);
                path+=(pen?'L':'M')+px+' '+py;pen=true;
                dots+=`<circle cx="${px}" cy="${py}" r="2.3" fill="${kind.color}"/>`;
            }
            return `<path d="${path}" fill="none" stroke="${kind.color}" stroke-width="2.2"/>${dots}`;
        }).join('');
        canvas.innerHTML=`<svg viewBox="0 0 ${w} ${ht}" data-x-start="${left}" data-x-end="${right}" role="img" aria-label="持仓加权评分走势">${[0,20,40,60,80,100].map(v=>`<path d="M${left} ${y(v)}H${right}" stroke="#e4ebf1"/><text x="${left-6}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}${lines}<text x="${left}" y="${ht-5}">${dates[0]}</text>${span?`<text x="${right}" y="${ht-5}" text-anchor="end">${latest}</text>`:''}<line class="pa-tracking-crosshair" y1="${top}" y2="${bottom}" stroke="#8fa0ae" stroke-dasharray="3 3" visibility="hidden"/><rect class="pa-tracking-hit" x="${left}" y="${top}" width="${right-left}" height="${bottom-top}" fill="transparent" tabindex="0" role="slider" aria-label="查看评分日期" aria-valuemin="0" aria-valuemax="${dates.length-1}" aria-valuenow="${dates.length-1}"/></svg>`;
        host.querySelector('.pa-tracking-readout').textContent=latest+'　'+Object.entries(scoreKinds).map(([k,s])=>s.label+' '+number(h.series[k].at(-1)[1],1)).join('　');
        bindScoreTracking(host);
    };
    // ResizeObserver delivers an initial size once the newly inserted table is laid out.
    const observer=new ResizeObserver(draw);
    observer.observe(canvas);
    return observer;
}
export function episode(path) {
    if (!path || path.length<2) return null;
    let peak=path[0], start=peak, trough=peak, depth=0;
    for (const point of path) {
        if(point.value>=peak.value)peak=point;
        const drop=1-point.value/peak.value;
        if(drop>depth){depth=drop;start=peak;trough=point;}
    }
    const recovery=depth>0?path.find(x=>x.date>trough.date && x.value>=start.value):null;
    return {start,trough,depth,recovery};
}
export function drawdownReview(rows,p,open=false) {
    const d=episode(p.path);
    if(!d)return '';
    if(!d.depth)return '<p class="pw-caption">区间内周度净值持续持平或创新高，最大回撤为 0.00%。</p>';
    const startWeights=new Map((p.contributions||[]).map(r=>[r.id,r.weight]));
    const records=rows.map(({fund})=>{
        const weight=startWeights.get(fund.id);
        const obs=observations(fund), nav=day=>obs.find(o=>o.date===day)?.nav;
        const a=nav(p.start), b=nav(d.start.date), c=nav(d.trough.date);
        return {name:fund.name,value:valid(weight)&&a>0&&b>0&&c>0?weight*(c-b)/a/d.start.value:null};
    }).sort((a,b)=>(a.value??Infinity)-(b.value??Infinity));
    const max=Math.max(...records.map(r=>Math.abs(r.value||0)));
    return `<section class="pw-episode"><div class="pw-episode-head"><h3>最大回撤复盘</h3><strong>−${percent(d.depth)}</strong></div>
    <dl class="pw-episode-dates"><div><dt>前高</dt><dd>${d.start.date}</dd></div><div><dt>低点</dt><dd>${d.trough.date}</dd></div><div><dt>收复前高</dt><dd>${d.recovery?d.recovery.date:'期末未修复'}</dd></div></dl>
    <details class="pw-draw" ${open?'open':''}><summary>查看持仓回撤贡献</summary><div class="pw-drawbody">${records.map(r=>`<div class="pw-hrow"><span>${safe(r.name)}</span>${bar(r.value,max)}<b>${pp(r.value)}</b></div>`).join('')}</div></details></section>`;
}
export function compactChart(chart, disclosure, path) {
    chart.dataset.zoomInner='1';
    const legend=chart.querySelector('.v3-chartlegend'), extra=chart.querySelector('.v3-excess-controls');
    if(legend && extra){
        legend.classList.add('pw-return-legend');
        legend.setAttribute('aria-label','收益走势与超额');
        const peer=legend.querySelector('[data-series-toggle="1"]');
        if(peer){
            peer.title=peer.textContent;
            peer.setAttribute('aria-label',peer.title);
            peer.lastChild.remove();
            peer.insertAdjacentHTML('beforeend','<b class="pw-lg-long">类别加权同类均值</b><b class="pw-lg-short">加权同类</b>');
        }
        const excess=extra.querySelector('button');
        excess.lastChild.remove();
        excess.insertAdjacentHTML('beforeend','<b class="pw-lg-long">同类超额（右轴）</b><b class="pw-lg-short">超额（右轴）</b>');
        legend.append(excess);
        extra.remove();
    }
    const svg=chart.querySelector('svg'), scale=0.76;
    svg.setAttribute('viewBox','0 0 1000 330');
    for(const child of svg.children){
        if(child.tagName==='text')child.setAttribute('y',Number(child.getAttribute('y'))*scale);
        else child.setAttribute('transform','scale(1 '+scale+')');
    }
    const d=episode(path);
    if(!d?.depth||!disclosure)return;
    const x=date=>70+(Number(chart.dataset.chartRight)-70)*(Date.parse(date)-Date.parse(path[0].date))/(Date.parse(path.at(-1).date)-Date.parse(path[0].date));
    const band=document.createElementNS(svg.namespaceURI,'rect');
    band.setAttribute('x',x(d.start.date));
    band.setAttribute('width',Math.max(1,x(d.trough.date)-x(d.start.date)));
    band.setAttribute('y',285*scale);
    band.setAttribute('height',105*scale);
    band.setAttribute('fill','#bb7184');
    band.setAttribute('opacity','.15');
    band.setAttribute('pointer-events','none');
    svg.prepend(band);
    const show=()=>band.style.display=disclosure.open?'':'none';
    disclosure.addEventListener('toggle',show);show();
}
// The series comes from an immutable published fund. Stable sorting preserves the
// original observation when multiple valid estimates share a date.
const durationSeries=new WeakMap();
function lastEstimate(series,date){
    if(!series?.length||!date)return null;
    let index=durationSeries.get(series);
    if(!index){
        index=series.filter(p=>p.date&&valid(p.value)&&p.value>0)
                    .sort((a,b)=>a.date===b.date?0:a.date>b.date?-1:1);
        durationSeries.set(series,index);
    }
    let first=0,end=index.length;
    while(first<end){
        const mid=(first+end)>>>1;
        if(index[mid].date>date)first=mid+1;else end=mid;
    }
    return index[first]??null;
}
export function latestDuration(base,funds,observationDate){
    const byId=new Map(funds.map(f=>[f.id,f]));
    const dates=new Set(base.dates);
    for(const f of funds){
        if(f.nav_date && f.nav_date<=base.cutoff)dates.add(f.nav_date);
        for(const p of f.detail_v3?.duration_history?.announcement||[])if(p.pub&&p.pub<=base.cutoff&&p.date&&p.date<=p.pub&&valid(p.value))dates.add(p.pub);
        if(valid(f.duration)&&f.duration>0&&f.duration_date&&f.duration_date<=base.cutoff)dates.add(f.duration_date);
    }
    if(observationDate && observationDate<=base.cutoff)dates.add(observationDate);
    const available=[...dates].sort().reverse(),date=available.includes(observationDate)?observationDate:available[0]||null;
    const holdings=base.holdings.map(row=>{
        const f=byId.get(row.id),history=f.detail_v3?.duration_history;
        let point=lastEstimate(history?.high_frequency,date);
        if(f.duration_date&&f.duration_date<=date&&valid(f.duration)&&f.duration>0&&(!point||f.duration_date>point.date))point={date:f.duration_date,value:f.duration};
        if(point)return {...row,date:point.date,value:point.value,source:'高频估计'};
        let filing=null;
        for(const p of history?.announcement||[]){
            if(p.pub&&p.pub<=date&&p.date&&p.date<=p.pub&&valid(p.value)&&p.value>=0&&(!filing||p.date>filing.date||(p.date===filing.date&&p.pub>filing.pub)))filing=p;
        }
        if(filing)return {...row,date:filing.date,published:filing.pub,value:filing.value,source:'公告久期'};
        return {...row,date:null,value:null,source:null};
    });
    const known=holdings.filter(h=>valid(h.value)),same=known.filter(h=>h.date===date&&h.source==='高频估计');
    const coveredWeight=known.reduce((sum,h)=>sum+h.weight,0);
    const contribution=known.length?known.reduce((sum,h)=>sum+h.weight*h.value,0):null;
    return {...base,dates:available,date,holdings,coveredWeight,knownProducts:known.length,sameCount:same.length,contribution,
        value:coveredWeight>=1-1e-10?contribution:null};
}
export function durationSummary(e){
    const same=e.sameCount, earlier=e.holdings.filter(h=>h.source==='高频估计'&&h.date!==e.date).length;
    const filings=e.holdings.filter(h=>h.source==='公告久期').length;
    return [same?'同日高频 '+same+' 只':'',earlier?'最近高频 '+earlier+' 只':'',filings?'公告久期 '+filings+' 只':'',e.totalProducts>e.knownProducts?'暂无估计 '+(e.totalProducts-e.knownProducts)+' 只':''].filter(Boolean).join(' · ');
}
export function scenarioDate(e){
    const dates=e.dates.slice(0,250);
    if(e.date&&!dates.includes(e.date))dates.push(e.date);
    return `<label class="pw-scenario-date">久期观察日 <select data-scenario-date aria-label="利率情景久期观察日">${dates.map(x=>`<option ${x===e.date?'selected':''}>${x}</option>`).join('')||'<option>暂无估计</option>'}</select></label>`;
}
export function scenarioControls(shock,amount){
    return `<div class="pw-sc-controls"><label>自定义利率变动 <span><input data-shock-input type="number" step="any" value="${shock??''}" placeholder="如 −12.5" aria-label="自定义利率变动（bp）"> bp</span></label><label>组合持仓市值 <span><input data-capital-input type="number" min="0" step="any" value="${amount??''}" placeholder="输入金额" aria-label="组合持仓市值（万元）"> 万元</span></label><small>利率上行填正数，下行填负数</small></div>`;
}
const cashFormat=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
function cash(v,withSign=false){
    return valid(v)?(withSign&&v>0?'+':'')+cashFormat.format(Object.is(v,-0)?0:v):'—';
}
export function scenario(e,rows,shock,amount){
    const funds=new Map(rows.map(r=>[r.fund.id,r.fund]));
    const items=e.holdings.map(h=>({...h,fund:funds.get(h.id),durationPart:valid(h.value)?h.weight*h.value:null}))
        .sort((a,b)=>(b.durationPart??-1)-(a.durationPart??-1));
    const full=valid(e.value), basis=full?e.value:e.contribution, label=full?'组合':'已覆盖持仓';
    const impact=(duration,change)=>valid(duration)&&valid(change)?-duration*change:null;
    const hasMoney=valid(amount)&&amount>=0;
    // Amount is in 万元. A one-basis-point move cancels the 10,000 unit conversion.
    const toCash=bp=>hasMoney&&valid(bp)?amount*bp:null;
    const tone=v=>valid(v)&&v!==0?(v>0?'gain':'loss'):'';
    const net=impact(basis,shock);
    const kpi=(name,v,unit,note,sign='')=>`<div class="pw-metric pw-sc-kpi"><span>${name}</span><strong class="${sign}">${v}<em>${unit}</em></strong><small>${note}</small></div>`;
    const table=items.map(r=>{
        const move=impact(r.durationPart,shock);
        return `<tr><th><strong>${safe(r.fund.name)}</strong><small title="${r.published?'披露日 '+safe(r.published):''}">${safe(r.fund.code)} · ${r.source?safe(r.source)+' '+safe(r.date):'暂无久期'}</small></th><td>${percent(r.weight)}</td><td>${number(r.value)}</td><td class="${tone(move)}">${signed(move)}</td>${hasMoney?`<td>${cash(toCash(r.durationPart))}</td><td class="${tone(move)}">${cash(toCash(move),true)}</td>`:''}</tr>`;
    }).join('');
    const bpText=valid(shock)?(shock>0?'+':'')+String(shock):'—';
    return `<div class="pw-stats pw-sc-kpis">${kpi(label+'久期'+(full?'':'贡献'),number(basis),'年',e.date||'暂无估计日')}
    ${kpi('利率变动',bpText,'bp','收益率曲线平行移动')}${kpi(label+'净值影响',valid(net)?signed(net/100):'—','%',valid(net)?signed(net)+' bp':'暂无情景结果',tone(net))}
    ${kpi('久期权重覆盖',number(e.coveredWeight*100,1),'%',durationSummary(e))}</div>
    <div class="pw-sc-grid"><article><div class="pw-sc-head"><h3>利率情景比较</h3><span>净值估计变动</span></div><div class="pw-sc-options">${[-25,-10,10,25].map(s=>{const move=impact(basis,s);return `<button type="button" data-shock="${s}" aria-pressed="${s===shock}"><span>${s>0?'上行':'下行'} ${Math.abs(s)} bp</span><b class="${tone(move)}">${valid(move)?signed(move/100)+'%':'—'}</b></button>`;}).join('')}</div>
    <div class="pw-cash-results"><div><span>${label}基点价值（DV01）</span><strong>${cash(toCash(basis))} <small>元 / bp</small></strong></div><div><span>${label}估算损益</span><strong class="${tone(net)}">${cash(toCash(net),true)} <small>元</small></strong></div></div>
    <p>${hasMoney?'按持仓久期作一阶估算。DV01 为利率变动 1 bp 对应的金额。':'填入组合持仓市值，可查看基点价值和当前情景的金额损益。'}</p></article>
    <article><div class="pw-sc-head"><h3>持仓利率敏感度</h3><span>按久期贡献排序</span></div><div class="pw-table-scroll"><table class="pw-sc-table"><thead><tr><th>持仓基金</th><th>权重</th><th>久期 / 年</th><th>净值影响 / bp</th>${hasMoney?'<th>DV01 / 元</th><th>估算损益 / 元</th>':''}</tr></thead><tbody>${table}</tbody><tfoot><tr><th>${label}合计</th><td>${percent(e.coveredWeight)}</td><td>${number(basis)}</td><td class="${tone(net)}">${signed(net)}</td>${hasMoney?`<td>${cash(toCash(basis))}</td><td class="${tone(net)}">${cash(toCash(net),true)}</td>`:''}</tr></tfoot></table></div></article></div>`;
}
