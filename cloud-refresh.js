// Owner-only dispatch. Visiting the page never starts a workflow.
const owner='yyysss12360', repo='/repos/'+owner+'/bond-fund-portal/actions';
const workflow=repo+'/workflows/bond-daily.yml';
const $=id=>document.getElementById(id);
const storedRun='bond-cloud-active-v1';
const current=document.documentElement.dataset.version;
const button=$('public-quote-refresh');
const setup=$('cloud-setup'), state=$('cloud-state');
let paired=false,watching=false,noticeTimer,pollTimer,epoch=0;
function note(text){
 const el=$('quote-result');
 clearTimeout(noticeTimer);el.textContent=text;el.hidden=false;
 noticeTimer=setTimeout(()=>el.hidden=true,6000);
}
function status(text,busy=false){
 state.textContent=text;
 button.dataset.cloud=busy?'busy':'idle';
 button.disabled=busy;
 button.querySelector('span').textContent=busy?'更新中…':'刷新净值';
 button.title=busy?text:paired?'查询净值并启动云端整站更新':'查询最新净值，站长可在数据更新情况中授权整站更新';
}
function render(value){
 paired=value;
 setup.hidden=value;
 $('cloud-remove').hidden=!value;
 status(value?'本机已授权。点击右上角“刷新净值”即可更新整站。':'当前只查询公开净值。站长授权后可一键更新整站。');
}
// Store an encrypted, repository-scoped credential only in the trusted browser.
// No credential in URLs, localStorage, application logs or the published repository.
async function vault(op,value){
 const db=await new Promise((ok,fail)=>{
  const r=indexedDB.open('bond-site-owner-v1',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('device');
  r.onerror=()=>fail(r.error);r.onsuccess=()=>ok(r.result);
 });
 try{
  return await new Promise((ok,fail)=>{
   const tx=db.transaction('device',op==='get'?'readonly':'readwrite');
   const store=tx.objectStore('device');
   const request=op==='put'?store.put(value,'owner'):store[op]('owner');
   tx.oncomplete=()=>ok(request.result);tx.onabort=()=>fail(tx.error);
  });
 }finally{db.close()}
}
async function saveCredential(value){
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value));
 await vault('put',{key,iv,bytes});
}
async function credential(){
 const record=await vault('get');
 if(!record)throw Error('unpaired');
 const {key,iv,bytes}=record;
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,bytes));
}
async function github(path,token,body){
 const options={cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
  signal:AbortSignal.timeout(18000),headers:{Accept:'application/vnd.github+json',
  Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2026-03-10'}};
 if(body){
  options.method='POST';options.headers['Content-Type']='application/json';
  options.body=JSON.stringify(body);
 }
 const r=await fetch('https://api.github.com'+path,options);
 if(!r.ok)throw Error(String(r.status));
 return r.status===204?{}:r.json();
}
function errorMessage(e){
 if(e.message==='401'||e.message==='unpaired')return '设备授权已失效，请重新授权。';
 if(['403','404','422'].includes(e.message))return '无权启动更新，请确认已选中指定仓库且 Actions 为读写权限。';
 if(e.message==='owner')return '只允许站长账号授权。';
 return '暂时无法确认云端状态，请稍后再试。';
}
function finish(text){
 clearTimeout(pollTimer);watching=false;
 localStorage.removeItem(storedRun);status(text);note(text);
}
async function release(){
 const r=await fetch(new URL('release.json?check='+Date.now(),import.meta.url),{cache:'no-store'});
 if(!r.ok)throw Error('release');
 const data=await r.json();
 if(data.presentation_ready!==true||!data.run_id)throw Error('release');
 return data;
}
async function poll(run,generation){
 if(generation!==epoch||!paired)return;
 const later=()=>{pollTimer=setTimeout(()=>poll(run,generation),15000)};
 if(document.hidden)return later();
 try{
  const jobs=await github(repo+'/runs/'+run.id+'/jobs',await credential());
  if(generation!==epoch)return;
  const daily=jobs.jobs.find(j=>j.name==='daily');
  if(jobs.jobs.some(j=>j.conclusion&& !['success','skipped'].includes(j.conclusion))){
   return finish('云端任务未完成，请查看线上版本，稍后重试。');
  }
  const steps=daily?.steps||[];
  const pushed=steps.find(s=>s.name==='Publish the reviewed public files');
  if(pushed?.conclusion==='success'||daily?.conclusion==='skipped'){
   const latest=await release();
   if(generation!==epoch)return;
   if(latest.run_id!==run.before&&Date.parse(latest.updated_at)>=run.since-60000){
    if(latest.run_id===current)return finish('已加载最新版本。');
    $('new-release').hidden=false;
    return finish('新版已发布。打开“数据更新情况”即可加载。');
   }
   if(Date.now()-Date.parse(pushed?.completed_at||daily?.completed_at)>15*60000)
    return finish('云端已完成，网页版本尚未确认。请稍后查看。');
   status('正在发布网页，请稍候…',true);
  }else if(daily?.conclusion==='success'&&pushed?.conclusion==='skipped'){
   return finish('已核对云端数据，没有变化，无需重新发布。');
  }else{
   const step=steps.find(s=>s.status==='in_progress')?.name;
   const label=step==='Refresh research'?'正在更新净值、业绩和久期':step==='Export website'?'正在生成网页并检查数据':step==='Publish the reviewed public files'?'正在发布网页':daily?.status==='in_progress'?'正在准备云端环境':'云端任务已排队';
   status(label+'，可关闭网页。',true);
  }
 }catch(e){
  if(generation!==epoch)return;
  if(['401','unpaired'].includes(e.message)){await forget();return finish(errorMessage(e))}
  if(['403','404'].includes(e.message))return finish('无法读取进度，请确认本机授权。');
  status('暂时无法获取进度，将自动重试。',true);
 }
 if(Date.now()-run.since>100*60000)return finish('进度查询已超时，请查看已发布的数据日期。');
 later();
}
async function start(){
 if(!paired||watching)return;
 watching=true;const generation=++epoch;
 status('正在连接云端…',true);
 let sending=false;
 try{
  const key=await credential();
  const list=await github(workflow+'/runs?branch=main&per_page=8',key);
  const live=list.workflow_runs.find(r=>r.status!=='completed');
  if(generation!==epoch)return;
  const since=live?Date.parse(live.created_at):Date.now();
  sending=!live;
  const id=live?.id??(await github(workflow+'/dispatches',key,{ref:'main',inputs:{website:'true'}})).workflow_run_id;
  if(generation!==epoch)return;
  if(!Number.isSafeInteger(id))throw Error('unknown');
  const run={id,before:current,since};
  localStorage.setItem(storedRun,JSON.stringify(run));
  const msg=live?'已有更新在进行，已接入进度。':'整站更新已启动，可关闭网页。';
  status(msg,true);note(msg);poll(run,generation);
 }catch(e){
  if(generation!==epoch)return;
  if(['401','unpaired'].includes(e.message))await forget();
  finish(sending&&!/^\d+$/.test(e.message)?'启动结果暂时未知，请稍后查看进度。':errorMessage(e));
 }
}
async function forget(){
 ++epoch;clearTimeout(pollTimer);watching=false;
 await vault('delete');localStorage.removeItem(storedRun);render(false);
}
$('cloud-remove').onclick=()=>forget().catch(()=>status('未能移除授权，请清除此网站的浏览器数据。'));
$('cloud-connect').onclick=async()=>{
 const field=$('cloud-key'),submit=$('cloud-connect');
 const key=field.value.trim();field.value='';
 if(!/^github[_]pat[_][a-zA-Z0-9_]{40,240}$/.test(key))return status('请使用 GitHub 生成的细粒度令牌。');
 submit.disabled=true;status('正在验证站长账号…');
 try{
  const user=await github('/user',key);
  if(user.login!==owner)throw Error('owner');
  const info=await github(workflow,key);
  if(info.state!=='active')throw Error('404');
  await saveCredential(key);
  render(true);setup.open=false;
  await start();
 }catch(e){status(errorMessage(e))}
 finally{submit.disabled=false}
};
export function bindCloud(refreshQuotes){
 if(window.top!==window.self){
  status('请直接打开网页以使用站长授权。');
  button.onclick=()=>refreshQuotes(true);return;
 }
 const init=(async()=>{
  try{
   render(Boolean(await vault('get')));
   const run=JSON.parse(localStorage.getItem(storedRun)||'null');
   if(paired&&Number.isSafeInteger(run?.id)&&Date.now()-run.since<100*60000){
    watching=true;status('正在恢复云端进度…',true);poll(run,++epoch);
   }
  }catch{render(false)}
 })();
 button.onclick=async()=>{
  await init;
  if(watching)return;
  const quotes=refreshQuotes(true);
  if(paired){await start();return}
  await quotes;
  if(!paired)note($('public-quote-state').textContent);
 };
}
