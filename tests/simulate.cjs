// node tests/simulate.cjs [每种策略每关的局数]，只在内存里运行。
const {game}=require('./harness.cjs');
const count=Number(process.argv[2]??100);
if(!Number.isSafeInteger(count)||count<1)throw Error('局数应为正整数');

// 不看黄道，不预测下一步。致力于测量简单策略在不同关卡的差异。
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
  let skipPaw=false;
  for(let turn=0;!s.over;turn++){
    if(turn>=80)throw Error('未能结算 '+level+' / '+i);
    const counts=Array(7).fill(0);
    for(const c of s.slots)counts[c.color]++;
    if(strategy===2&&!skipPaw&&s.charge===2&&s.slots.length>=4){
      g.click('power');
      g.tap(pick(s.slots,c=>counts[c.color]));
      // 同色车可能还在迷雾里，取消瞄准，下一步先出车。
      if(s.aim){skipPaw=true;g.click('power');continue;}
    }else{
      g.tap(pick(g.api.freeCars(),c=>strategy===0?0:(s.order===c.color?4:0)+counts[c.color]));
      skipPaw=false;
    }
    for(let ticks=0;s.rolling;ticks++){
      if(ticks>30)throw Error('连锁未结束 '+level+' / '+i);
      g.step(200);
    }
  }
  return mode==='rescue'?!!s.receipt:g.BoardRules.result(s)==='won';
}
const rows=[];
for(const mode of ['level','rescue']){
  for(let level=1;level<=10;level++){
    const row={mode,level};
    for(const [index,key] of ['random','match','matchAndPaw'].entries()){
      const g=game({storage:null});
      g.api.meta.seenLong=true;
      g.api.meta.sound=false;
      let won=0;
      for(let i=1;i<=count;i++)won+=Number(run(g,mode,level,index,i));
      row[key]=won;
    }
    rows.push(row);
  }
}
console.log('各策略每关运行 '+count+' 局。表中为通关局数，未使用道具或复活。');
console.table(rows);
