import {readJSON} from './resources.js';
readJSON('data/data_refresh_summary.json',{retain:true}).then(summary=>{
  for(const el of document.querySelectorAll('[data-header-date]')){
    const v=summary[el.dataset.headerDate];
    if(v){el.dateTime=v;el.textContent=v.replaceAll('-','.')}
  }
}).catch(()=>{});
