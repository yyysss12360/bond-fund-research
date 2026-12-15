import {portalFetch as fetch} from './public-reader.js';
let namesByCode={}, lookups=new WeakMap(), groups=new WeakMap();
export function setShareNames(value) {
  namesByCode=value;
  lookups=new WeakMap(); groups=new WeakMap();
}
export async function loadShareNames(){
  const response=await fetch('share-names.json');
  if(!response.ok)throw Error('基金份额名称读取失败');
  setShareNames(await response.json());
}
function normalized(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    .replace(/^(\d{6})\.(of|sh|sz)$/, '$1')
    .replace(/\(([a-z])(?:类份额|份额|类)?\)$/, '$1')
    .replace(/([a-z])(?:类份额|份额|类)$/, '$1');
}

let lastTerm, lastKey;
function normalizeQuery(term){
 if(term!==lastTerm||lastKey===undefined){lastTerm=term;lastKey=normalized(term)}
 return lastKey;
}
function lookup(f){
 let entry=lookups.get(f);
 if(entry)return entry;
 const exact=new Map(), texts=[];
 const add=(name,code)=>{
   const key=normalized(name);
   if(!key)return;
   if(!exact.has(key))exact.set(key,code);
   texts.push(key);
 };
 add(f.name,f.code);add(f.code,f.code);
 for(const code of f.share_codes||[]){add(code,code);add(namesByCode[code],code)}
 entry={exact,texts,company:normalized(f.company),manager:normalized(f.manager)};
 lookups.set(f,entry);
 return entry;
}
export function exactShare(fund,term){
 return lookup(fund).exact.get(normalizeQuery(term));
}
export function matchesFund(fund,term,extra=[]){
 const q=normalizeQuery(term), entry=lookup(fund);
 if(!q)return true;
 for(const text of entry.texts)if(text.includes(q))return true;
 for(const x of extra)if((x===fund.company?entry.company:x===fund.manager?entry.manager:normalized(x)).includes(q))return true;
 return false;
}
export function exactFunds(funds,term){
 let index=groups.get(funds);
 if(!index){
   index=new Map();
   for(const f of funds)for(const key of lookup(f).exact.keys()){
      if(index.has(key))index.get(key).push(f);else index.set(key,[f]);
   }
   groups.set(funds,index);
 }
 return index.get(normalizeQuery(term))||[];
}
export function findExactFund(funds,term){
 const matches=exactFunds(funds,term);
 return matches.length===1?matches[0]:undefined;
}
export function matchedShareLabel(fund, term) {
  const code = exactShare(fund, term);
  return code && code !== fund.code ? [namesByCode[code], code].filter(Boolean).join(' · ') : '';
}

export function shareOption(fund, term) {
  const key = normalized(term);
  const code = fund.share_codes?.find(value =>
    value.includes(key) || normalized(namesByCode[value]).includes(key)) || fund.code;
  return {code, name: namesByCode[code] || fund.name};
}
