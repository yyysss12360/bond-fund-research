export const DURATION_DEFINITIONS={
 high_frequency:{name:'高频久期',formula:'D = Σ(βⱼ × Dⱼ)',text:'基金收益对中债分期限指数收益作约束加权绝对偏差回归，β为回归系数，Dⱼ为同日指数修正久期。动态选池，收益平滑3日，回看60或100个交易日；结果为净资产口径。'},
 announcement:{name:'公告久期',formula:'D = (ΔV下降 − ΔV上升) ÷ (2 × δ × 净资产)',text:'采用半年报、年报的对称利率冲击情景。ΔV为对应情景下净资产变动金额，δ为利率变动幅度的小数值，例如25bp＝0.0025。'},
 holdings:{name:'重仓券久期',formula:'D = Σ(市值ⱼ × 修正久期ⱼ) ÷ Σ市值ⱼ',text:'对已披露且有估值久期的债券按市值加权，反映这部分持仓的债券资产久期；同时展示逐券覆盖比例。'}
};
export const durationDefinitionText=key=>{const d=DURATION_DEFINITIONS[key];return d?d.formula+'。'+d.text:'';};
export function durationDefinitionsHTML(){return '<details class="duration-definitions"><summary>久期定义与公式</summary>'+Object.values(DURATION_DEFINITIONS).map(d=>`<div><b>${d.name}</b><span class="duration-formula">${d.formula}</span><p>${d.text}</p></div>`).join('')+'</details>';}
