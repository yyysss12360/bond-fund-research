import {portalFetch as fetch} from './public-reader.js';
import {matchesFactor} from './factor-search.js';
async function renderFactorDetail(...args){const module=await import('./research-detail.js');return module.renderFactorDetail(...args);}

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='bond-factor-builder-v1';

export function createResearchLab({detailContainer,builderContainer,rows,datasets,initialDataset,returnTreatment='raw',readOnly=false,onCountChange,onOpenFund,toast}){
 let dataset=initialDataset,selected=[],busy=false,detailVersion=0,runVersion=0;
 const settings={mode:'default',value:30,start:'2021-10-29',end:'2026-09-30'};
 const cached=new Map();
 let definitionPromise;
 async function detailedDefinition(row){
  if(row.definition?.detail)return row.definition;
  if(!definitionPromise)definitionPromise=fetch('data/factor_definitions.json').then(response=>{if(!response.ok)throw Error('定义文件未加载');return response.json();}).catch(()=>{definitionPromise=null;return null;});
  const definitions=await definitionPromise;
  return {...row.definition,detail:row.definition?.detail||definitions?.definitions?.[row.key],common:definitions?.common};
 }
 function setDataset(next){
  if(dataset.id===next.id)return;
  dataset=next;detailVersion++;runVersion++;busy=false;
  detailContainer.hidden=true;detailContainer.innerHTML='';
  
 }
 async function selectFactor(row,currentDataset){
  setDataset(currentDataset);
  const version=++detailVersion,detailUrl=row.detail_url||'data/factor_details/'+dataset.id+'/'+row.key+'.json',cacheKey=detailUrl;
  detailContainer.hidden=false;
  detailContainer.innerHTML=`<div class="research-detail-loading" role="status"><strong>${esc(row.name)}</strong><p>正在读取逐期预测、分组与持仓路径…</p></div>`;
  detailContainer.scrollIntoView({behavior:'smooth',block:'start'});
  try{
   if(!cached.has(cacheKey)){
    const response=await fetch(detailUrl);
    if(!response.ok)throw Error('该因子的详细数据尚未发布，请稍后刷新。');
    const content=await response.json();if(cached.size>=8)cached.delete(cached.keys().next().value);cached.set(cacheKey,content);
   }
   if(version!==detailVersion||!detailContainer.isConnected)return;
   const definition=await detailedDefinition(row);
   if(version!==detailVersion||!detailContainer.isConnected)return;
   await renderFactorDetail(detailContainer,cached.get(cacheKey),{definition,onOpenFund});
  }catch(error){if(version===detailVersion&&detailContainer.isConnected)detailContainer.innerHTML=`<div class="research-detail-loading" role="alert"><strong>${esc(row.name)}</strong><p>${esc(error.message)}</p></div>`;}
 }
 return {selectFactor,setDataset};
}
