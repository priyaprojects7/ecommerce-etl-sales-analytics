function clamp(value,min,max){return Math.min(max,Math.max(min,value));}
function simulateScenario(input={}) {
  const revenue=Math.max(0,Number(input.revenue)||0);
  const units=Math.max(0,Number(input.units)||0);
  const costAvailable=input.costAvailable===true&&Number.isFinite(Number(input.cost));
  const cost=costAvailable?Math.max(0,Number(input.cost)):null;
  const priceChangePct=clamp(Number(input.priceChangePct)||0,-80,200);
  const costChangePct=clamp(Number(input.costChangePct)||0,-80,200);
  const discountChangePct=clamp(Number(input.discountChangePct)||0,-50,50);
  const elasticity=clamp(Number(input.demandElasticity??-1),-3,0);
  const effectivePriceChange=(1+priceChangePct/100)*(1-discountChangePct/100)-1;
  const unitChangePct=clamp(elasticity*effectivePriceChange*100,-95,300);
  const projectedUnits=units*(1+unitChangePct/100);
  const unitRevenue=units?revenue/units:0;
  const projectedRevenue=projectedUnits*unitRevenue*(1+priceChangePct/100)*(1-discountChangePct/100);
  const projectedCost=costAvailable?(units?cost/units:0)*projectedUnits*(1+costChangePct/100):null;
  const profit=projectedCost===null?null:projectedRevenue-projectedCost;
  const baselineProfit=costAvailable?revenue-cost:null;
  return {
    baseline:{revenue,units,cost,profit:baselineProfit},
    assumptions:{priceChangePct,costChangePct,discountChangePct,demandElasticity:elasticity,unitChangePct},
    projected:{revenue:projectedRevenue,units:projectedUnits,cost:projectedCost,profit,margin:profit===null||projectedRevenue===0?null:profit/projectedRevenue*100},
    changes:{revenue:projectedRevenue-revenue,units:projectedUnits-units,cost:projectedCost===null||cost===null?null:projectedCost-cost,profit:profit===null||baselineProfit===null?null:profit-baselineProfit},
    limitations:["Demand response is a user-supplied constant elasticity assumption.","The model holds product mix and per-unit economics constant.","No seasonality, capacity constraints, competitor response, or external events are modeled.","This is a scenario calculation, not a forecast."]
  };
}
module.exports={simulateScenario,clamp};
