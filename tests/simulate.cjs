// node tests/simulate.cjs [每种策略每关的局数]，只在内存里运行。
const {game}=require('./harness.cjs');
const count=Number(process.argv[2]??100);
if(!Number.isSafeInteger(count)||count<1)throw Error('局数应为正整数');

// 只决定下一步，不看后续局面。第四种策略优先凑色，同分时先移开黄道车。
function run(g,mode,level,strategy,i){
  if(mode==='rescue')g.api.rescue(level);
  else g.api.go(level);
  const s=g.api.state(),random=g.mulberry32(level*10000+i);
  function pick(options,score){
    const max=Math.max(...options.map(score));
    const best=options.filter(c=>score(c)===max);
    if(!best.length)throw Error('没有出口，关卡 '+level+' 第 '+i+' 局');
    return best[Math.floor(random()*best.length)];
  }
  let skipPaw=false,choice;
  for(let turn=0;!s.over;turn++){
    if(turn>=80)throw Error('未能结算 '+level+' / '+i);
    // 只统计连锁结束后确实可操作的发车选择。
    if(!choice&&s.decision)choice={step:s.moves,space:s.cap-s.slots.length};
    const counts=Array(7).fill(0);
    for(const c of s.slots)counts[c.color]++;
    if(strategy>=2&&!skipPaw&&s.charge===2&&s.slots.length>=4){
      g.click('power');
      g.tap(pick(s.slots,c=>counts[c.color]));
      // 同色车可能还在迷雾里，取消瞄准，下一步先出车。
      if(s.aim){skipPaw=true;g.click('power');continue;}
    }else{
      g.tap(pick(g.api.freeCars(),c=>{
        const lane=s.lanes.some(l=>!l.safe&&l.row===c.fy);
        return strategy===0?0:(s.order===c.color?4:0)+counts[c.color]+(strategy===3&&lane?0.5:0);
      }));
      skipPaw=false;
    }
    for(let ticks=0;s.rolling;ticks++){
      if(ticks>30)throw Error('连锁未结束 '+level+' / '+i);
      g.step(200);
    }
  }
  const ok=mode==='rescue'?!!s.receipt:g.BoardRules.result(s)==='won';
  const left=s.cars.filter(c=>c.state==='grid').length;
  return {decision:choice?.step,space:choice?.space,after:choice?s.moves-choice.step:null,auto:+(s.departure==="full"),won:+ok,swift:+!!s.receipt?.swift,full:+(ok&&s.lanes.length>0&&s.lanes.every(l=>l.safe)),nearClear:+(ok&&s.lanes.length>0&&left<=3)};
}
function median(steps){
  if(!steps.length)return null;
  steps.sort((a,b)=>a-b);
  const mid=Math.floor(steps.length/2);
  return steps.length%2?steps[mid]:(steps[mid-1]+steps[mid])/2;
}
const rows=[];
for(const mode of ['level','rescue']){
  for(let level=1;level<=(mode==='rescue'?20:10);level++){
    const row={mode,level};
    for(const [index,key] of ['random','match','matchAndPaw','laneTiebreak'].entries()){
      if(mode==='level'&&index===3)continue;
      const g=game({storage:null});
      g.api.meta.seenLong=true;
      g.api.meta.sound=false;
      const decisions=[],after=[];let lastSpace=0;
      let won=0,full=0,nearClear=0,swift=0,auto=0;
      for(let i=1;i<=count;i++){
        const r=run(g,mode,level,index,i);
        if(r.decision!=null){decisions.push(r.decision);after.push(r.after);if(r.space===1)lastSpace++;}
        auto+=r.auto;won+=r.won;full+=r.full;nearClear+=r.nearClear;swift+=r.swift;
      }
      row[key]=won;
      if(mode==='rescue'&&level!==6&&index===3){
        row.laneFull=full;row.laneSwift=swift;
        if(decisions.length||auto){
          row.choices=decisions.length;row.firstMove=median(decisions);row.after=median(after);row.lastSpace=lastSpace;row.auto=auto;
        }
      }
      if(index===2&&mode==='rescue'&&level!==6){
        row.fullRescue=full;row.nearClear=nearClear;row.swift=swift;
      }
    }
    rows.push(row);
  }
}
console.log('各策略每关运行 '+count+' 局。表中为通关局数，不使用道具、救援哨、主动发车或复活。');
console.log('fullRescue 与 nearClear 分别表示 matchAndPaw 中救齐、过关时场内余车不超过 3 辆的局数。');
console.log('swift 为 matchAndPaw 达成快救的局数。laneFull 和 laneSwift 为同分先救援策略的全救与快救局数。');
console.log('同分优先黄道策略中，choices 为可主动发车的局数，firstMove 为这些局首次可发车的手动步数中位数，auto 为槽满自动发车局数。');
console.log('after 为首次可以发车后到结算的手动步数中位数，lastSpace 为首次选择时只剩一格的局数。');
console.table(rows);
