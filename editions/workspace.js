(function workspace(){
'use strict';
const id=new URLSearchParams(location.search).get('design')||'original';
const designs={ink:'墨账本',xinying:'欣盈',fusion:'小鹿融合'};
if(!Object.hasOwn(designs,id))return;
const root=document.documentElement;
root.dataset.design=id;
const qs=(selector,el=document)=>el.querySelector(selector);
const qsa=(selector,el=document)=>[...el.querySelectorAll(selector)];
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>v.toLocaleString('zh-CN');
const styles=['themes','shared',id,'module-views'];
for(const name of styles){const link=document.createElement('link');link.rel='stylesheet';link.href=`editions/${name}.css?v=20261201-compact-holdings`;document.head.append(link);}
function adaptPortalColors(){
 // Keep the original module layouts, cascade order and breakpoints. Rebind the
 // portal's blue/neutral chrome to this edition; grade and series colors carry data.
 const colorProperties=new Set(['color','background','background-color','background-image','box-shadow','border','border-color','border-top','border-bottom','border-left','border-right','outline','outline-color','accent-color','scrollbar-color','text-decoration-color']);
 const colorLiteral=/#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?\s*\)|\b(?:white|black|whitesmoke)\b/gi;
 const cache=new Map();
 function convert(raw,kind){const key=raw+kind;if(cache.has(key))return cache.get(key);let rgba;
 if(raw.startsWith('#')){let hex=raw.slice(1);if(hex.length<5)hex=[...hex].map(c=>c+c).join('');rgba=hex.match(/../g).map(s=>parseInt(s,16));if(rgba.length>3)rgba[3]/=255;}
 else if(raw.startsWith('rgb'))rgba=raw.match(/[\d.]+/g).map(Number);else rgba=raw==='black'?[0,0,0]:raw==='whitesmoke'?[245,245,245]:[255,255,255];
 const [r,g,b,a=1]=rgba,hi=Math.max(r,g,b),lo=Math.min(r,g,b),light=(hi+lo)/510,neutral=hi-lo<25,blue=b>=r&&b>=g-7&&g>r-7;
 if(!a||(!neutral&&!blue))return raw;
 let token;if(kind==='line')token=light<.55&&!neutral?'--accent':'--line';else if(kind==='shadow')token='--shadow-ink';else if(kind==='text')token=light>.85?'--on-solid':light<.27?'--ink':light<.58&&!neutral?'--accent':'--muted';else token=light>.98?'--surface':light>.91?'--soft':light>.76?'--tint':light>.63?'--line':neutral&&light<.18?'--ink':'--accent';
 const value=a<1?`color-mix(in srgb,var(${token}) ${Math.round(a*100)}%,transparent)`:`var(${token})`;cache.set(key,value);return value;}
 function walk(list){let output='';for(const rule of list){
 if(rule.type===CSSRule.MEDIA_RULE||rule.type===CSSRule.SUPPORTS_RULE){const inner=walk(rule.cssRules);if(inner)output+=rule.cssText.split('{')[0]+'{'+inner+'}';continue;}
 if(rule.type!==CSSRule.STYLE_RULE||/grade-|gradeText|data-series|series-|upside|downside|positive|negative|risk-(?:low|high)|tone-(?:red|green)|\.rise\b|\.fall\b/i.test(rule.selectorText))continue;
 let body='';for(const prop of rule.style){if(!colorProperties.has(prop))continue;const value=rule.style.getPropertyValue(prop),kind=prop.includes('shadow')?'shadow':/border|outline/.test(prop)?'line':prop==='color'?'text':'bg';
 const converted=value.replace(colorLiteral,c=>convert(c,kind));if(converted!==value)body+=prop+':'+converted+(rule.style.getPropertyPriority(prop)?'!important':'')+';';}if(body)output+=rule.selectorText+'{'+body+'}';
 }return output;}
 const style=document.createElement('style');style.dataset.workspacePalette='';let rules='';
 for(const sheet of document.styleSheets){if(!sheet.href||!sheet.href.startsWith(location.origin+'/')||sheet.href.includes('/editions/'))continue;rules+=walk(sheet.cssRules);}
 style.textContent=rules;document.head.insertBefore(style,document.querySelector('link[href^="editions/"]'));
}
adaptPortalColors();
const paths={screen:'M3 4h18l-7 8v6l-4 2v-8z',detail:'M5 20V5h9l5 5v10z M14 5v5h5 M8 16l3-3 2 2 3-3',pk:'M4 18V9h5v9z M15 18V5h5v13z',portfolio:'M3 8h18v12H3z M8 8V5h8v3 M3 12q9 5 18 0',environment:'M2 18l5-9 4 5 4-10 7 12',research:'M8 3h8 M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3 M8 15h8',book:'M4 4h13q3 0 3 3v13H7q-3 0-3-3z M8 4v16 M12 9h5 M12 12h4',sliders:'M3 7h5m4 0h9 M3 17h9m4 0h5 M8 4v6 M16 14v6',down:'m6 9 6 6 6-6',arrow:'m9 6 6 6-6 6',chart:'M4 19V5 M4 19h17 M7 15l4-5 3 2 6-7',stack:'M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',office:'M3 21h18 M5 21V4h10v17 M15 10h4v11 M8 8h1m2 0h1 M8 12h1m2 0h1 M8 16h1m2 0h1 M9 21v-2h2v2',clock:'M12 5v7l4 2 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',table:'M3 5h18v14H3z M3 10h18 M9 10v9',palette:'M4 17L15 4l5 4-11 13H4z M12 8l5 4',style:'M4 5h16v14H4z M10 5v14',close:'M6 6l12 12 M18 6 6 18'};
const icon=k=>`<svg class="ws-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${paths[k]}"/></svg>`;
const themes=[['jade','松墨','#1c5a46'],['indigo','靛蓝','#26418f'],['plum','紫檀','#5f3a72'],['sand','暖砂','#8a5522'],['dune','素砂','#aa8853'],['graphite','石墨','#3b4149'],['crimson','胭脂','#a13a4e'],['midnight','子夜','#4ecfa1']];
const defaultColor={ink:'research-blue',xinying:'jade',fusion:'deer'}[id];
if(id==='ink')themes.unshift(['research-blue','研究蓝','#07589e'],['paper','墨白','#111111']);
if(id==='fusion')themes.unshift(['deer','小鹿原色','#3362eb']);
const themeKey={ink:'bond:ink:palette',xinying:'bond:xy:theme',fusion:'bond:fusion:theme'}[id];
let activeSnapshot,mode=sessionStorage.getItem('bond:display:'+id)||(id==='xinying' && innerWidth>700?'table':'cards');
function selectTheme(value,remember=true){
 root.dataset.theme=themes.some(([k])=>k===value)?value:defaultColor;
 if(remember)localStorage.setItem(themeKey,root.dataset.theme);
 const nativePalette=id==='ink'?'paper':defaultColor;
 root.dataset.colorMode=root.dataset.theme===nativePalette?'default':'tinted';
 qsa('[data-ws-theme]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.wsTheme===root.dataset.theme)));
}
const urlFor=(version,hash)=>{const u=new URL(location.href);if(version)u.searchParams.set('design',version);else u.searchParams.set('design','original');u.hash=hash??location.hash;return u.href;};
const brand=qs('.shell>header>div:first-child'),head=qs('.shell>header');
brand.classList.add('ws-brand');brand.insertAdjacentHTML('afterbegin',`<span class="ws-brand-mark">${icon('book')}</span>`);
const nav=qs('.portal-nav');for(const b of qsa('[data-view]',nav))b.insertAdjacentHTML('afterbegin',icon(b.dataset.view));
if(id==='ink'){nav.insertAdjacentHTML('afterbegin',`<div class="ws-rail-title"><span>${icon('book')}</span><b>债基研究</b></div>`);}
const controls=document.createElement('div');controls.className='ws-appearance';
controls.innerHTML=`<details class="ws-pop"><summary>${icon('palette')}配色</summary><div class="ws-menu ws-colors">${themes.map(([k,l,c])=>`<button type="button" data-ws-theme="${k}"><i style="--sw:${c}"></i>${l}</button>`).join('')}</div></details>`+`<details class="ws-pop"><summary>${icon('style')}版本</summary><div class="ws-menu ws-versions">${Object.entries(designs).map(([k,v])=>`<a data-edition="${k}" ${id===k?'aria-current="page"':''} href="${escape(urlFor(k))}">${v}版</a>`).join('')}<a data-edition="" href="${escape(urlFor(''))}">原版</a></div></details>`;
head.append(controls);
const oldInk=id==='ink' ? localStorage.getItem('bond:ink:theme') : null;
selectTheme(localStorage.getItem(themeKey) || (oldInk!=='paper' && oldInk),false);
controls.addEventListener('toggle',e=>{if(!e.target.open)return;for(const d of qsa('details',controls))if(d!==e.target)d.open=false;for(const a of qsa('a[data-edition]',controls))a.href=urlFor(a.dataset.edition);},true);
document.addEventListener('pointerdown',e=>{if(!controls.contains(e.target))qsa('details',controls).forEach(d=>d.open=false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const d of qsa('details[open]',controls)){d.open=false;d.querySelector('summary').focus();}});
controls.addEventListener('click',e=>{const btn=e.target.closest('[data-ws-theme]');if(btn){selectTheme(btn.dataset.wsTheme);const pop=btn.closest('details');pop.open=false;pop.querySelector('summary').focus();}const a=e.target.closest('a[data-edition]');if(a){a.href=urlFor(a.dataset.edition);if(a.dataset.edition&&qs('#rows')&&activeSnapshot)sessionStorage.setItem('bond:carry:'+a.dataset.edition,JSON.stringify(activeSnapshot()));}});
function takeFilters(){const key='bond:carry:'+id,raw=sessionStorage.getItem(key);sessionStorage.removeItem(key);if(raw)try{return JSON.parse(raw);}catch{}}
const activeTypes=['中长期纯债','短债','一级债基'];
function filterLauncher(){return `<button type="button" class="ws-filter-launch" data-filter-open>${icon('sliders')}全部筛选</button>`;}
function headingMarkup(){return `<div class="ws-overview"><div class="ws-overview-title"><h2>基金筛选</h2><p>按产品类型、持仓风格、评分及可投条件筛选基金</p></div><div class="ws-matched"><span>符合条件的产品</span><div><strong data-matched>—</strong><small> / <span data-universe>—</span> 只</small></div></div><div class="ws-counts">${activeTypes.map((v,i)=>`<div><span>${v}</span><strong data-n="${i}">—</strong></div>`).join('')}</div></div>`;}
function mountScreen({refresh,snapshot}){
 activeSnapshot=snapshot;
 const app=qs('#app'),origHeading=qs('.portal-module-heading',app),filters=qs('.sv3-filters',app),results=qs('.sv3-results',app);
 const overview=document.createElement('div');overview.className='ws-screen-head';overview.innerHTML=headingMarkup();origHeading.replaceWith(overview);
 const toolbar=qs('.sv3-filter-toolbar',filters),body=qs('.sv3-filter-body',filters);
 const filterHeading=qs('.portal-subtitle',filters);if(filterHeading)filterHeading.remove();
 const editor=document.createElement('dialog');editor.className='ws-filter-sheet';editor.setAttribute('aria-labelledby','ws-filter-label');
 editor.innerHTML=`<div class="ws-sheet-top"><span class="ws-grip"></span><h2 id="ws-filter-label">筛选条件</h2><button type="button" data-filter-close aria-label="关闭筛选条件">${icon('close')}</button></div><div class="ws-sheet-scroll"></div><div class="ws-sheet-foot"><span>符合条件 <b data-matched>—</b> 只</span><button type="button" class="ws-main-action" data-filter-close>查看结果</button></div>`;
 qs('.ws-sheet-scroll',editor).append(body);filters.append(editor);
 const quick=document.createElement('div');quick.className='ws-quick';quick.innerHTML=`<div class="ws-quick-title"><h3>筛选条件</h3>${filterLauncher()}</div><div class="ws-quick-groups"></div>`;filters.append(quick);
 const rtitle=qs('.portal-subtitle',results);if(rtitle)rtitle.textContent='基金列表';
 const resultHead=document.createElement('div');resultHead.className='ws-results-head';if(rtitle)resultHead.append(rtitle);else resultHead.innerHTML='<h3>基金列表</h3>';resultHead.insertAdjacentHTML('beforeend',`<div class="ws-mode" role="group" aria-label="结果展示方式"><button data-layout="cards">${icon('grid')}${id==='fusion'?'产品卡片':'产品列表'}</button><button data-layout="table">${icon('table')}指标表格</button></div>`);results.prepend(resultHead);
 if(id==='xinying'){overview.append(filters);results.insertBefore(toolbar,resultHead.nextSibling);}
 if(id==='ink'){results.insertBefore(toolbar,resultHead.nextSibling);overview.after(filters);}
 if(id==='fusion'){filters.insertBefore(toolbar,quick);}
 const bar=qs('.sv3-resultbar',results);if(id!=='xinying')qs('#count',bar).classList.add('ws-resultcount');
 const hints=document.createElement('div');hints.className='ws-card-sort';hints.innerHTML='<label>添加排序 <select aria-label="卡片排序指标"><option value="">选择指标</option></select></label>';qs('#sort-controls',results).after(hints);
 const cards=document.createElement('div');cards.className='ws-products';qs('.sv3-table-scroll',results).before(cards);
 const history=qs('.selection-history',results);if(history&&rtitle){const jump=document.createElement('button');jump.className='ws-history-jump';jump.textContent='历史名单';jump.onclick=()=>{history.scrollIntoView({block:'start'});};resultHead.append(jump);}
 if(id==='ink')filters.insertAdjacentHTML('beforeend',`<button class="ws-fab" data-filter-open>${icon('sliders')}筛选条件</button>`);
 const close=()=>editor.close();qsa('[data-filter-close]',editor).forEach(b=>b.onclick=close);
 editor.addEventListener('click',e=>{if(e.target!==editor)return;const r=editor.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();});
 overview.parentElement.querySelectorAll('[data-filter-open]').forEach(b=>b.onclick=()=>editor.showModal());
 qs('.ws-quick-groups',filters).onclick=e=>{const b=e.target.closest('[data-quick]');if(b){const original=qsa('[data-chip]',body).find(el=>el.dataset.chipGroup===b.dataset.group&&el.dataset.chip===b.dataset.quick);original?.click();}};
 qsa('[data-layout]',resultHead).forEach(b=>b.onclick=()=>{mode=b.dataset.layout;sessionStorage.setItem('bond:display:'+id,mode);refresh();});
 hints.querySelector('select').onchange=e=>{const choice=e.target.value;if(choice)qsa('#table-head [data-sort]').find(b=>b.dataset.sort===choice)?.click();e.target.value='';};
 // Group secondary list settings into one disclosure and keep frequent actions in reach.
 const choicePanel=document.createElement('details');
 choicePanel.className='ws-list-settings';
 choicePanel.innerHTML='<summary>排序与指标</summary><div class="ws-settings-body"></div>';
 const settings=qs('.ws-settings-body',choicePanel);
 const tools=qs('.sv3-table-actions',bar);
 const pk=qs('#go-pk',tools);
 resultHead.append(pk);
 settings.append(tools,qs('#sort-controls',results),hints);
 const count=qs('#count',bar);
 resultHead.querySelector('h3').after(count);
 bar.remove();
 toolbar.querySelector('.sv3-filter-actions')&&qs('.ws-sheet-scroll',editor).prepend(toolbar.querySelector('.sv3-filter-actions'));
 const listLine=document.createElement('div');listLine.className='ws-list-line';
 resultHead.after(listLine);
 if(id!=='fusion')listLine.append(toolbar);
 listLine.append(qs('#active-filters',results),choicePanel);
 const showTable=()=>{if(mode!=='table'){mode='table';sessionStorage.setItem('bond:display:'+id,mode);refresh();}};
 qs('#columns',settings).addEventListener('click',showTable);qs('#preset',settings).addEventListener('change',showTable);
}
function fundVisual(fund){
 if(fund.type==='一级债基')return {symbol:'stack',tone:'mixed'};
 if(fund.style==='信用型')return {symbol:'office',tone:'credit'};
 return {symbol:'chart',tone:'rate'};
}
function fundCard(f,basket,cell){
 const name=escape(f.name),key=escape(f.id),code=escape(f.code),desc=escape([f.type,f.style].filter(Boolean).join(' · '));
 const {symbol,tone}=fundVisual(f);
 const metric=(k,label)=>`<div><span>${label}</span><b>${cell(f,k)}</b></div>`;
 return `<article class="ws-fund"><div class="ws-fund-id"><span class="ws-product-mark ${tone}">${icon(symbol)}</span><div><button data-open="${key}" class="ws-name">${name}</button><div class="ws-fund-meta"><span>${code}</span> · ${desc}</div></div></div><div class="ws-fund-values">${metric('R','综合分')}${metric('ann1y','近1年年化收益')}${metric('mdd5y','近5年最大回撤')}</div><div class="ws-card-actions"><label class="ws-pick"><input type="checkbox" data-pick="${key}" ${basket.has(f.id)?'checked':''}>加入对比</label><button class="ws-evaluate" data-open="${key}">基金评价 ${icon('arrow')}</button></div><div class="ws-fund-foot">${cell(f,'eligible')}<span>净值 ${escape(f.nav_date||'未披露')}</span></div></article>`;
}
function updateResults({filtered,universe,pageRows,basket,cols,cell,columnLabel}){
 const app=qs('#app'),filters=qs('.sv3-filters',app);if(!filters)return;
 qsa('[data-matched]',app).forEach(el=>el.textContent=n(filtered.length));qs('[data-universe]',app).textContent=n(universe);
 const counts=new Map();for(const f of filtered)counts.set(f.type,(counts.get(f.type)||0)+1);
 qsa('[data-n]',app).forEach(el=>el.textContent=n(counts.get(activeTypes[Number(el.dataset.n)])||0));
 const keys=id==='fusion'?['type','style','rating']:['type','style'];
 const quick=qs('.ws-quick-groups',filters);
 const fragments=keys.map(k=>{const group=qs(`.sv3-filter-body [data-group="${k}"]`,filters);return `<div class="ws-quick-row"><b>${escape(group.querySelector('h3').textContent)}</b><div>${qsa('[data-chip]',group).map(b=>`<button data-group="${k}" data-quick="${escape(b.dataset.chip)}" aria-pressed="${b.getAttribute('aria-pressed')}">${escape(b.textContent)}</button>`).join('')}</div></div>`;}).join('');
 if(quick.innerHTML!==fragments){const focused=quick.contains(document.activeElement)?document.activeElement:null;const group=focused?.dataset.group,value=focused?.dataset.quick;quick.innerHTML=fragments;if(group)qsa('[data-quick]',quick).find(b=>b.dataset.group===group&&b.dataset.quick===value)?.focus({preventScroll:true});}
 const result=qs('.sv3-results',app);result.dataset.layout=mode;
 qsa('[data-layout]',qs('.ws-mode',result)).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.layout===mode)));
 const select=qs('.ws-card-sort select',result),prev=select.dataset.cols;
 if(prev!==cols.join('|')){select.innerHTML='<option value="">选择指标</option>'+qsa('#table-head [data-sort]',result).map(b=>`<option value="${escape(b.dataset.sort)}">${escape(columnLabel(b.dataset.sort))}</option>`).join('');select.dataset.cols=cols.join('|');}
 qs('.ws-products',result).innerHTML=mode==='cards'?(pageRows.map(f=>fundCard(f,basket,cell)).join('')||'<p class="ws-empty">没有符合条件的产品。可移除已选条件或重置筛选。</p>'):'';
}
window.bondWorkspace={takeFilters,mountScreen,updateResults,icon,escape,fundVisual};
})();

