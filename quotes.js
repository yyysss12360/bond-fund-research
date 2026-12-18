// Public daily disclosures are a separate view. The published research series remains date-aligned.
import {readJSON} from './resources.js';
const feed='https://fund.eastmoney.com/Data/Fund_JJJZ_Data.aspx';
const query='?t=1&lx=1&letter=&gsid=&text=&sort=fcode,asc&page=1,50000&dt=&atfc=&onlySale=0';
const clock=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const validDay=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const numeric=v=>typeof v==='string'&&/^-?\d{1,6}(?:\.\d{1,7})?$/.test(v)?Number(v):null;
const price=v=>{const n=numeric(v);return n>0&&n<100000?n:null};
const pct=n=>n==null?'':(n>0?'+':'')+(100*n).toFixed(2)+'%';
export const isQuote=k=>['quote_date','quote_unit','quote_acc','quote_daily'].includes(k);
// The market-wide table may publish six places where the fund's own record has four.
function agrees(old,quoted){
 if(old==null||quoted==null)return old===quoted;
 return old===quoted||Math.round(old*10000)===Math.round(quoted*10000)&&
     (Math.abs(old*10000-Math.round(old*10000))<1e-7||Math.abs(quoted*10000-Math.round(quoted*10000))<1e-7);
}
let book=new Map(),known,basePromise,pending,checked=0;
const status={busy:false,date:'',count:0,matched:0,kind:'saved'};
export const lookup=code=>book.get(code)?.at(-1);
export function shareQuotes(code,fallback=[]){
 const map=new Map(fallback.map(row=>[row[0],row]));
 for(const q of book.get(code)||[])map.set(q.quote_date,[q.quote_date,q.quote_unit,q.quote_acc]);
 return [...map.values()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-2);
}
function publishedQuotes(){
 if(!basePromise){
  basePromise=readJSON('data/quotes.json',{retain:true}).then(data=>{
   known=new Set(data.codes);
   for(const [code,values] of Object.entries(data.observations))book.set(code,values.map(([quote_date,quote_unit,quote_acc])=>({quote_date,quote_unit,quote_acc,quote_daily:null})));
   publish();
  }).catch(err=>{basePromise=null;throw err});
 }
 return basePromise;
}
// Read only the provider's public, market-wide table. No fund list, holdings or identity are included.
function publicTable(){
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe');
  frame.setAttribute('sandbox','allow-scripts');
  frame.credentialless=true;frame.referrerPolicy='no-referrer';frame.hidden=true;
  frame.title='公开基金净值表';frame.setAttribute('aria-hidden','true');
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(18)),n=>n.toString(16).padStart(2,'0')).join('');
  const dispose=()=>{clearTimeout(timer);window.removeEventListener('message',receive);frame.remove()};
  const receive=e=>{
    if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.nonce!==nonce)return;
    dispose();resolve(e.data.table);
  };
  const timer=setTimeout(()=>{dispose();reject(Error('净值表暂未加载'))},16000);
  window.addEventListener('message',receive);
  const csp="default-src 'none'; script-src 'nonce-"+nonce+"' "+feed+"; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
  frame.srcdoc='<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="'+csp+'">'+
    '<script src="'+(feed+query+'&_='+Date.now()).replaceAll('&','&amp;')+'" referrerpolicy="no-referrer"><\/script>'+
    '<script nonce="'+nonce+'">const data=globalThis.db;let table=null;'+
     'if(Array.isArray(data?.datas)&&data.datas.length<=50000){table={dates:data.showday,total:data.record,rows:data.datas.map(r=>[r[0],r[3],r[4],r[5],r[6],r[8]])}}'+
     'parent.postMessage({nonce:"'+nonce+'",table},"*");<\/script>';
  document.body.appendChild(frame);
 });
}

export function reconcileQuotes(table,universe,existing,today=clock()){
 const {dates,rows,total}=table||{};
 if(!Array.isArray(dates)||dates.length!==2||!dates.every(validDay)||dates[0]<=dates[1]||dates[0]>today||
   !Array.isArray(rows)||rows.length>50000||rows.length!==Number(total))throw Error('日期或记录数不完整');
 const next=new Map(existing),seen=new Set();
 let readable=0,conflicts=0,fresh=0;
 for(const row of rows){
   if(!Array.isArray(row)||row.length!==6||typeof row[0]!=='string'||!universe.has(row[0]))continue;
   const [id,unit,acc,prev,preAcc,change]=row;
   if(seen.has(id))throw Error('份额重复');
   seen.add(id);
   const current=price(unit),prior=price(prev);
   const entries=[];
   if(prior&&price(preAcc))entries.push({quote_date:dates[1],quote_unit:prior,quote_acc:price(preAcc),quote_daily:null});
   if(current&&price(acc)){
    const move=numeric(change);
    entries.push({quote_date:dates[0],quote_unit:current,quote_acc:price(acc),quote_daily:prior&&move!==null&&move>=-100&&move<1000?move/100:null});
   }
   if(!entries.length)continue;
   const saved=existing.get(id)||[], byDay=new Map(saved.map(q=>[q.quote_date,q]));
   if(entries.some(q=>{
     const old=byDay.get(q.quote_date);
     return old&&(!agrees(old.quote_unit,q.quote_unit)||old.quote_acc!=null&&!agrees(old.quote_acc,q.quote_acc));
   })){conflicts++;continue}
   for(const q of entries){
    const priorValue=byDay.get(q.quote_date);
    if(priorValue){
     q.quote_unit=priorValue.quote_unit;q.quote_acc=priorValue.quote_acc??q.quote_acc;
     q.quote_daily??=priorValue.quote_daily;
    }
    byDay.set(q.quote_date,q);
   }
   readable++;
   if(entries.at(-1).quote_date>(saved.at(-1)?.quote_date||''))fresh++;
   next.set(id,[...byDay.values()].sort((a,b)=>a.quote_date.localeCompare(b.quote_date)).slice(-2));
 }
 if(seen.size<universe.size*.90||readable<universe.size*.55||conflicts>universe.size*.05)throw Error('净值覆盖不足');
 return {next,matched:seen.size,readable,conflicts,fresh};
}
export function drawQuote(el){
 if(!el)return;
 const q=lookup(el.dataset.quoteCode);
 el.hidden=!q;
 if(!q)return;
 el.textContent='单位净值 '+q.quote_unit.toFixed(4)+(q.quote_daily==null?'':'  '+pct(q.quote_daily))+'  ·  '+q.quote_date;
}
function publish(){
 let latest='',count=0;
 for(const history of book.values()){
  const day=history.at(-1)?.quote_date;
  if(day>latest){latest=day;count=1}else if(day===latest)count++;
 }
 status.date=latest;status.count=count;
 document.querySelectorAll('[data-quote-code]').forEach(drawQuote);
 const message=status.busy?'查询最新披露…':status.kind==='live'?'最新披露 '+latest+' · '+count.toLocaleString('zh-CN')+' 个份额':status.kind==='offline'?(latest?'查询未成功，保留最近可用净值 · '+latest:'净值暂时无法载入'):'等待查询';
 document.querySelectorAll('#public-quote-state,.public-quote-bar').forEach(el=>el.textContent=message);
 const time=document.querySelector('#quote-time');
 if(time&&checked)time.textContent='最近查询（北京时间） '+new Date(checked).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
 const btn=document.querySelector('#public-quote-refresh');
 if(btn&&btn.dataset.cloud!=='busy'){btn.disabled=status.busy;btn.querySelector('span').textContent=status.busy?'查询中…':'刷新净值'}
 window.dispatchEvent(new CustomEvent('quote-book',{detail:{...status}}));
}
export function refreshQuotes(force=false){
 if(pending)return pending;
 if(!force&&Date.now()-checked<15*60*1000)return Promise.resolve();
 status.busy=true;publish();
 pending=(async()=>{
  try{
   await publishedQuotes();
   const result=reconcileQuotes(await publicTable(),known,book);
   book=result.next;
   Object.assign(status,{kind:'live',matched:result.matched,readable:result.readable,conflicts:result.conflicts,fresh:result.fresh});
  }catch{status.kind='offline'}
  finally{status.busy=false;checked=Date.now();pending=null;publish()}
 })();
 return pending;
}
export function updateQuoteBar(){publish()}
export function renderQuoteCell(q,key){
 if(!q||q[key]==null)return '—';
 if(key==='quote_date')return q.quote_date;
 if(key==='quote_daily')return '<span class="'+(q[key]>0?'q-pos':q[key]<0?'q-neg':'')+'">'+pct(q[key])+'</span>';
 return q[key].toFixed(4);
}
