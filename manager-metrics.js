// Shared by the fund detail and manager product table.
export function managerTenureMetrics(manager={}){
 const finite=x=>x!=null&&x!==''&&Number.isFinite(+x);
 const days=finite(manager.days)&&+manager.days>=0?+manager.days:null;
 const total=finite(manager.return)?+manager.return:null;
 const span=finite(manager.return_days)?Number(manager.return_days):days;
 const annual=span>0&&total!==null&&total>=-1?(total===-1?-1:Math.expm1(Math.log1p(total)*365.25/span)):null;
 return {years:days===null?null:days/365.25,annual:Number.isFinite(annual)?annual:null};
}
