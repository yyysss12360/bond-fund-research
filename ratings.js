// Presentation grades only: never recompute the published scores or rankings.
export const GRADE_RULE_TEXT='A1 ≥90 · A2 ≥80 · B1 ≥70 · B2 ≥60 · C1 ≥50 · C2 ≥40 · D1 ≥30 · D2 ≥20 · E1 ≥10 · E2 <10';
export const projectGrade=value=>value==null||!Number.isFinite(+value)?'未评级':value>=80?'A':value>=60?'B':value>=40?'C':value>=20?'D':'E';
export const projectRating=value=>projectGrade(value)==='未评级'?'未评级':projectGrade(value)+((Math.min(99.999999,Math.max(0,+value))%20)>=10?'1':'2');
// Keep the displayed value on the same side of a grade boundary as the raw score.
export function scoreDisplay(value){
  if(projectGrade(value)==='未评级')return '—';
  for(let digits=1;digits<=8;digits++){
    const text=(+value).toFixed(digits);
    if(projectRating(+text)===projectRating(value))return text;
  }
  return String(value);
}
export function gradeDescription(f,key='R'){
  const family=f.type==='一级债基'?'一级债基池':'纯债池';
  const scope=key==='Q'?family:family+' · '+(f.score_style||'评分风格未披露');
  const meaning={R:'风险调整后收益信号的相对位置',P:'收益信号的相对位置',Q:'历史风险的相对位置，高分代表较低风险'}[key];
  return `${scope}；${meaning}。${GRADE_RULE_TEXT}。${f.score_reference?`观察期 ${f.score_paired_weeks} 个有效周；`:''}评分采用 ${f.score_share_name||f.name}（${f.score_share_code||f.code}）。`;
}
