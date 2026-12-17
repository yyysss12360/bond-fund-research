import {readJSON} from './resources.js';
readJSON('data/data_refresh_summary.json',{retain:true}).then(summary=>{
  for(const el of document.querySelectorAll('[data-header-date]')){
    const v=summary[el.dataset.headerDate];
    if(v){el.dateTime=v;el.textContent=v.replaceAll('-','.')}
  }
  document.querySelector('#research-state').textContent=summary.products.toLocaleString('zh-CN')+' 只产品 · 其中 '+summary.scored.toLocaleString('zh-CN')+' 只已评分';
  document.querySelector('#research-time').textContent=summary.updated_at.slice(0,16).replace('T',' ');
}).catch(()=>{document.querySelector('#research-state').textContent='研究日期暂时无法读取，请重新加载页面'});
