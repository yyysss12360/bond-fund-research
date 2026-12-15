export const monitorTemplate=`<div id="monitor-pane">
<div class="portal-module-heading"><div><h2>投资组合跟踪分析</h2></div><div class="pro-sections" aria-label="投资组合功能"><button id="to-analysis" type="button" aria-pressed="false">组合分析</button><button type="button" aria-pressed="true">持仓监测</button></div></div>
<div id="monitor-body">
<section class="panel monitor-controls"><div class="toolbar"><label>监测组合 <select id="portfolio"></select></label><button id="new-portfolio">新建</button><button id="rename">重命名</button><button id="edit-holdings">编辑持仓</button><a id="analysis" class="button">分析此组合</a><div class="search monitor-search"><input id="search" type="search" placeholder="输入代码或基金名称，添加持仓" autocomplete="off" aria-label="搜索基金"><div id="matches" class="matches" hidden></div></div><div class="actions"><button id="rules">监测阈值</button><button id="import">导入记录</button><input id="import-file" type="file" accept=".json" hidden><button id="export">导出记录</button></div></div><div id="overview" class="overview"></div></section>
<div class="tabs" role="tablist"><button class="active" data-tab="events" role="tab">监测事件</button><button data-tab="holdings" role="tab">持仓概览</button><button data-tab="companies" role="tab">公司与舆情</button><button data-tab="tasks" role="tab">复核日历</button><button data-tab="sources" role="tab">数据覆盖</button></div>
<section id="workspace" class="panel"><p class="empty">正在读取数据…</p></section>
<div class="monitor-foot"><span id="stamp"></span><span id="scope-summary"></span><span>记录保存在当前浏览器 · 支持导入和导出</span></div>
<dialog id="dialog"><div class="dialog-head"><h2 id="dialog-title"></h2><button id="close" aria-label="关闭">×</button></div><div id="dialog-body"></div></dialog>
</div></div>`;
