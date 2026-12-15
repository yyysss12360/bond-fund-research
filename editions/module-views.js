(() => {
  'use strict';
  const workspace = window.bondWorkspace;
  const escape = workspace?.escape || (value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
  const icon = workspace?.icon || (name => {
    const paths = {portfolio:'M4 7h16v14H4z M8 7V3h8v4 M4 11l8 3 8-3',chart:'M4 3v17h17 M7 15l4-5 4 3 6-8',office:'M5 21V3h10v18 M15 9h4v12 M8 7h4 M8 11h4 M8 15h4',stack:'m3 7 9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',arrow:'m9 5 7 7-7 7'};
    return `<svg class="ws-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.chart}"/></svg>`;
  });
  const edition = document.documentElement.dataset.design;
  const select = (parent, selector) => parent.querySelector(selector);
  const el = (tag, className) => Object.assign(document.createElement(tag), { className });
  const percentage = value => (100 * value).toFixed(2) + '%';
  let editorSession;

  function mountPortfolio(ctx, draft) {
    if (!edition || edition === 'xinying') return mountInlinePortfolio(ctx, draft);
    const page = document.getElementById('portfolio-page');
    const section = select(page, '#pw-input');
    const dialog = el('dialog', 'hold-dialog');
    dialog.setAttribute('aria-labelledby', 'hold-dialog-title');
    dialog.innerHTML = `<div class="hold-dialog-head"><h2 id="hold-dialog-title">编辑持仓</h2><button type="button" data-dismiss aria-label="取消并关闭">${icon('close')}</button></div>
      <div class="hold-edit-tabs" role="group" aria-label="编辑内容"><button type="button" data-tab="input">基金录入</button><button type="button" data-tab="weights">权重分配</button></div>
      <div class="hold-dialog-body"></div><p class="hold-error" role="alert" hidden></p>`;
    const body = select(dialog, '.hold-dialog-body');
    const input = select(section, '#pw-editor');
    const weights = select(section, '.pw-holdings-editor');
    const stateLabel = select(section, '#pa-input-state');
    const apply = select(section, '.pw-applybar');
    const share = select(section, '#pa-share');
    body.append(input, weights);
    select(input, '.pw-blockhead h3').textContent = '基金名单';
    select(weights, '.pw-blockhead h3').textContent = '分配权重';
    dialog.append(apply);
    page.append(dialog);

    section.className = 'hold-workspace';
    section.innerHTML = `<div class="hold-overview"></div><section class="hold-book"><div class="hold-book-head"><h3>持仓明细</h3><div class="hold-actions"><button type="button" class="hold-edit">${icon('sliders')}编辑持仓</button></div></div><div class="hold-list"></div></section>`;
    share.textContent = '复制链接';
    select(section, '.hold-actions').prepend(share);
    body.prepend(stateLabel);
    const opener = select(section, '.hold-edit');
    const error = select(dialog, '.hold-error');
    let snapshot;
    function showTab(name) {
      input.hidden = name !== 'input';
      weights.hidden = name !== 'weights';
      dialog.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
      body.scrollTop = 0;
    }
    function open() {
      if (dialog.open) return;
      snapshot = draft.snapshot();
      error.hidden = true;
      showTab('input');
      dialog.showModal();
      select(dialog, '[data-tab=input]').focus();
    }
    opener.onclick = open;
    dialog.addEventListener('click', event => {
      const tab = event.target.closest('[data-tab]');
      if (tab) showTab(tab.dataset.tab);
      if (event.target.closest('[data-dismiss]')) dialog.close('cancel');
    });
    dialog.addEventListener('close', () => {
      if (snapshot && dialog.returnValue !== 'applied') draft.restore(snapshot);
      snapshot = null;
      dialog.returnValue = '';
      opener.focus({ preventScroll: true });
    });
    select(section, '.hold-list').onclick = event => {
      const link = event.target.closest('[data-holding]');
      if (link) ctx.open(link.dataset.holding);
    };
    editorSession = { section, dialog, open, error };
    select(section, '.hold-overview').textContent = '正在读取组合持仓…';
  }

  function mountInlinePortfolio(ctx, draft) {
    const section = document.getElementById('pw-input');
    const input = select(section, '#pw-editor');
    const weights = select(section, '.pw-holdings-editor');
    const stateLabel = select(section, '#pa-input-state');
    const apply = select(section, '.pw-applybar');
    const share = select(section, '#pa-share');
    section.className = 'hold-workspace hold-inline-workspace';
    section.replaceChildren();
    section.innerHTML = `<div class="hold-overview"></div><div class="hold-edit-layout"><section class="hold-inline-editor" aria-label="编辑持仓"><div class="hold-inline-head"><h3>编辑持仓</h3><button type="button" class="hold-reset">还原</button></div><div class="hold-edit-tabs" role="group" aria-label="编辑内容"><button type="button" data-tab="input">基金录入</button><button type="button" data-tab="weights">权重分配</button></div><div class="hold-inline-body"></div><p class="hold-error" role="alert" hidden></p></section><section class="hold-book"><div class="hold-book-head"><h3>持仓明细</h3><div class="hold-actions"></div></div><div class="hold-list"></div></section></div>`;
    const editor = select(section, '.hold-inline-editor');
    const body = select(editor, '.hold-inline-body');
    body.append(stateLabel, input, weights);
    editor.append(apply);
    const demo = select(input, '#pa-demo');
    const demoToolbar = demo.parentElement;
    const submitRow = el('div', 'hold-submit-row');
    submitRow.append(demo, select(apply, '#pa-run'));
    apply.append(submitRow);
    if (!demoToolbar.children.length) demoToolbar.remove();
    const list = select(section, '.hold-list');
    list.tabIndex = 0;
    list.setAttribute('role', 'region');
    list.setAttribute('aria-label', '组合持仓明细，可滚动查看');
    share.textContent = '复制链接';
    select(section, '.hold-actions').append(share);
    select(input, '.pw-blockhead h3').textContent = '基金名单';
    select(weights, '.pw-blockhead h3').textContent = '分配权重';
    let snapshot;
    const error = select(editor, '.hold-error');
    function showTab(name) {
      input.hidden = name !== 'input';
      weights.hidden = name !== 'weights';
      editor.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tab === name)));
    }
    editor.addEventListener('click', event => {
      const tab = event.target.closest('[data-tab]');
      if (tab) showTab(tab.dataset.tab);
    });
    editor.addEventListener('input', () => { error.hidden = true; });
    select(editor, '.hold-reset').onclick = () => {
      if (snapshot) draft.restore(snapshot);
      error.hidden = true;
    };
    select(section, '.hold-list').onclick = event => {
      const link = event.target.closest('[data-holding]');
      if (link) ctx.open(link.dataset.holding);
    };
    editorSession = { section, editor, error, applied: () => { snapshot = draft.snapshot(); error.hidden = true; } };
    showTab('input');
    select(section, '.hold-overview').textContent = '正在读取组合持仓…';
  }

  function editError(message) {
    const session = editorSession;
    if (session?.editor?.isConnected) {
      session.error.textContent = message;
      session.error.hidden = false;
      return true;
    }
    if (!session?.dialog.isConnected) return false;
    if (!session.dialog.open && select(session.section, '.hold-identity')) return false;
    session.open();
    session.error.textContent = message;
    session.error.hidden = false;
    if (!select(session.section, '.hold-identity')) select(session.section, '.hold-overview').textContent = '等待有效持仓';
    return true;
  }

  function holdingsApplied(rows, state, holdingType) {
    const session = editorSession;
    if (!session?.section.isConnected) return;
    const groups = new Map();
    for (const row of rows) {
      const group = holdingType(row.fund);
      groups.set(group, (groups.get(group) || 0) + row.weight);
    }
    const ordered = [...groups].sort((a, b) => b[1] - a[1]);
    const groupIndex = new Map(ordered.map(([key], i) => [key, i]));
    const swatch = i => `var(--hold-tone-${i % 5})`;
    const name = state.name || (state.demo ? '演示组合' : '自选组合');
    const mode = state.weightMode === 'equal' ? '等权持有' : '自定义权重';
    const largest = Math.max(...rows.map(row => row.weight));
    const identity = `<div class="hold-identity"><div class="hold-account"><span>${icon('portfolio')}</span><b>${escape(name)}</b></div><div class="hold-quantity"><span>持仓基金</span><div><strong>${rows.length}</strong><small>只</small></div></div><div class="hold-facts"><div><span>配置方式</span><b>${mode}</b></div><div><span>最大单只权重</span><b>${rows.length ? percentage(largest) : '—'}</b></div></div></div>`;
    let edge = 0;
    const stops = ordered.map(([, weight], i) => {
      const start = edge;
      edge += weight * 100;
      return `${swatch(i)} ${start}% ${edge}%`;
    });
    const allocation = `<section class="hold-allocation"><h3>类型配置</h3><div class="hold-allocation-body"><div class="hold-ring" aria-hidden="true" style="background:conic-gradient(${stops.join(',') || 'transparent 0% 100%'})"><div><b>${ordered.length}</b><small>类资产</small></div></div><ul>${ordered.map(([key, value], i) => `<li><i style="--tone:${swatch(i)}"></i><span>${escape(key)}</span><b>${percentage(value)}</b></li>`).join('')}</ul></div></section>`;
    select(session.section, '.hold-overview').innerHTML = identity + allocation;
    select(session.section, '.hold-list').innerHTML = rows.map(({ fund, weight }) => {
      const group = holdingType(fund);
      const fundIcon = workspace?.fundVisual(fund).symbol || (fund.type === '一级债基' ? 'stack' : fund.style === '信用型' ? 'office' : 'chart');
      return `<button class="hold-row" type="button" data-holding="${escape(fund.id)}" style="--tone:${swatch(groupIndex.get(group))}"><span class="hold-symbol">${icon(fundIcon)}</span><span class="hold-product"><strong>${escape(fund.name)}</strong><small>${escape(fund.code)} <i>·</i> ${escape(group)}</small></span><span class="hold-weight"><b>${percentage(weight)}</b><span class="hold-meter"><i style="width:${percentage(weight)}"></i></span></span><span class="hold-chevron">${icon('arrow')}</span></button>`;
    }).join('');
    if (session.dialog?.open) session.dialog.close('applied');
    session.applied?.();
  }

  function disclosure(panel, title, current, open = false) {
    const box = el('details', 'module-options');
    const summary = el('summary', 'module-options-toggle');
    const titleNode = el('strong', '');
    const valueNode = el('span', 'module-options-value');
    titleNode.textContent = title;
    const chevron = el('span', 'module-options-icon');
    chevron.innerHTML = icon('down');
    summary.append(titleNode, valueNode, chevron);
    panel.before(box);
    box.append(summary, panel);
    box.open = open;
    const update = () => { valueNode.textContent = current(); };
    box.addEventListener('input', () => queueMicrotask(update));
    box.addEventListener('click', () => queueMicrotask(update));
    update();
    queueMicrotask(update);
    new MutationObserver(update).observe(panel, {subtree:true, attributes:true, attributeFilter:['class','aria-pressed']});
    return box;
  }
  function sectionNav(nav) {
    if (!nav || nav.classList.contains('edition-sections')) return;
    nav.classList.add('edition-sections');
    const entries = [...nav.querySelectorAll(':scope > a, :scope > button')];
    const motifs = { history:'chart', scores:'grid', contribution:'stack', structure:'portfolio', bonds:'stack', scenario:'sliders', adjust:'style', 'detail-scores':'grid', 'detail-performance':'chart', 'holding-experience':'clock', 'detail-portfolio':'portfolio', 'detail-scale':'stack', 'detail-manager':'office', 'detail-brief':'detail', environment:'environment', selection:'sliders', base:'book', active:'research' };
    entries.forEach((entry, i) => {
      const key = entry.dataset.jump || entry.dataset.workspace || entry.dataset.library || entry.hash?.slice(1);
      if (edition === 'fusion') {
        const mark = el('span','edition-section-mark');
        mark.innerHTML = icon(motifs[key] || 'book');
        mark.style.setProperty('--mark-color',['#2862ce','#008268','#965825','#704899'][i % 4]);
        entry.prepend(mark);
      }
    });
    nav.addEventListener('keydown', e => {
      const item = e.target.closest('a,button');
      const index = entries.indexOf(item);
      if (index < 0 || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? entries.length - 1 : (index + (e.key === 'ArrowRight' ? 1 : -1) + entries.length) % entries.length;
      entries[next].focus();
    });
  }

  let watchingFund;
  function watchFundSections(nav) {
    watchingFund?.disconnect();
    const links = [...nav.querySelectorAll('a[href^="#"]')];
    function highlight(link) {
      links.forEach(a => a === link ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'));
    }
    const sections = links.map(link => document.getElementById(link.hash.slice(1)));
    highlight(links[0]);
    nav.addEventListener('click', event => { const link = event.target.closest('a'); if (link) highlight(link); });
    watchingFund = new IntersectionObserver(() => {
      if (!nav.isConnected) { watchingFund.disconnect(); return; }
      const boundary = Math.max(150, nav.getBoundingClientRect().bottom + 50);
      let current = 0;
      sections.forEach((section, i) => { if (section && section.getBoundingClientRect().top <= boundary) current = i; });
      highlight(links[current]);
    }, {rootMargin:'-15% 0px -65% 0px'});
    sections.filter(Boolean).forEach(section => watchingFund.observe(section));
  }
  function mountPK(count) {
    const panel = document.querySelector('.pk-picker');
    disclosure(panel, '选择对比基金', () => `已选 ${count} / 5`, count === 0);
  }
  function mountResearch() {
    const panel = document.querySelector('.research-filters');
    const caption = () => [...panel.querySelectorAll('button.active,button[aria-pressed=true]')].map(b => b.textContent.trim().split('\n')[0]).filter(Boolean).slice(0,3).join(' · ');
    disclosure(panel, '因子筛选与排序', caption);
    sectionNav(document.querySelector('.research-page .v3-detailnav'));
  }
  function mountEnvironment(host) {
    const controls = select(host, '.de-controls');
    const summary = select(host, '[data-de-summary]');
    const box = disclosure(controls, '观测设置', () => [...controls.querySelectorAll('button.active')].map(b => b.textContent).join(' · '));
    summary.after(box);
  }
  function arrangeInkFund(hero) {
    const identity = select(hero, '.v3-fundidentity');
    const title = select(identity, '.v3-fundtitle');
    const profile = select(identity, '.v3-fundprofile');
    const metadata = el('div', 'ink-fund-meta');
    metadata.append(select(title, 'span'), select(profile, '.v3-profile-type'), select(profile, '.v3-profile-style'));
    identity.prepend(metadata);
    const figures = el('div', 'ink-fund-facts');
    const ranks = select(identity, '.v3-class-ranks');
    if (ranks) figures.append(ranks);
    const duration = select(profile, '.v3-profile-duration');
    figures.append(duration);
    for (const metric of [...(ranks?.children || []), duration]) {
      const label = el('small', 'ink-fund-fact-label');
      label.textContent = metric.firstChild.textContent.trim();
      metric.firstChild.replaceWith(label);
    }
    const dealing = el('details', 'ink-fund-dealing');
    const toggle = el('summary', '');
    toggle.textContent = '交易信息与限额';
    dealing.append(toggle, select(identity, '.v3-fundoperations'));
    figures.append(dealing);
    profile.remove();
    const footer = el('div', 'ink-fund-footer');
    footer.append(select(identity, '.v3-date'), select(hero, '.v3-heroactions'));
    hero.prepend(identity);
    hero.append(figures, footer);
  }

  function mountFund(root) {
    const nav = select(root,'.v3-detailnav');
    const hero = select(root,'.v3-fundhero');
    if (edition === 'ink') arrangeInkFund(hero);
    const examples = select(root,'.v3-examplebar');
    const breadcrumb = select(root,'.v3-breadcrumb');
    const tools = el('div','detail-switch-tools');
    breadcrumb.before(tools);
    tools.append(breadcrumb);
    if (examples) tools.append(examples);
    const box = disclosure(tools,'切换基金',()=> '');
    const lastHero = edition === 'ink' ? select(root,'.v3-scorestrip') || hero : hero;
    lastHero.after(nav);
    nav.before(box);
    sectionNav(nav);
    watchFundSections(nav);
  }
  window.bondPortfolioView = { mountPortfolio, holdingsApplied, editError };
  if (workspace) Object.assign(workspace, { mountPortfolio, holdingsApplied, editError, sectionNav, mountPK, mountResearch, mountEnvironment, mountFund });
  else {
    document.documentElement.dataset.portfolioLayout = 'inline';
    for (const name of ['editions/module-views.css', 'original-portfolio.css']) {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = `${name}?v=20261201-compact-holdings`;
      document.head.append(link);
    }
  }
})();


