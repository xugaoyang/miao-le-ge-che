// 从 index.html 直接执行游戏逻辑，不复制实现，不需要 npm install。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {game,Storage}=require('./harness.cjs');

const trip=(g,...keys)=>{
  const s=g.api.state();
  for(const key of keys){
    const c=s.grid[key];
    assert.ok(c,'missing grid car at '+key);
    if(!s.aim)assert.ok(g.api.freeCars().includes(c),'blocked grid car at '+key);
    g.tap(c);
  }
};
const go=g=>{g.click('hLevel');return g.api.state();};
const lose=g=>{trip(g,0,1,2,3,4,8,7);g.step(510);};
const port=g=>{g.click('gamePause');g.click('leave');};
const startRush=g=>{g.click('hRush');g.click('startRush');return g.getRace();};

test('首页、图鉴和装扮不产生虚假开局，原存档与道具礼包保留',()=>{
  const storage=new Storage();
  storage.setItem('mlgc2_coins',87);storage.setItem('mlgc2_level',5);
  const g=game({storage});g.step(400);
  for(const [id,back] of [['hHelp','gotIt'],['hTown','tBack'],['hDex','dexClose'],['hWard','wBack'],['hTrial','trialBack']]){
    g.click(id);g.click(back);assert.ok(g.isHome());
  }
  assert.equal(g.trial.read().runs.length,0);
  assert.equal(g.api.meta.coins,87);
  assert.equal(go(g).level,5);port(g);g.step(1300);
  assert.ok(g.ids.get('mask').hidden,'长车说明不应在首页弹出');
  assert.equal(go(g).level,5);
  assert.equal(g.api.meta.inv.undo,1);
});

test('第一站可长按预览，被挡不会入槽，按单充满后可跨障碍消除并拿三星',()=>{
  const g=game(),s=go(g);
  g.tap(s.grid[0],300);g.tap(s.grid[10]);assert.equal(s.slots.length,0);
  trip(g,0,7,17);
  assert.equal(s.charge,2);assert.equal(s.orders,1);
  assert.equal(g.api.meta.coins,5);
  assert.ok(g.api.blockerOf(s.grid[10]).car);
  g.click('power');g.click('power');assert.equal(s.aim,false);
  g.click('power');trip(g,10);
  for(const i of [10,13,18])assert.equal(s.grid[i],null);
  assert.equal(s.charge,0);assert.equal(s.grabs,1);
  trip(g,2,4,15,1,8,14,3,5,12);
  assert.ok(s.over);assert.equal(g.api.trial().total.won,1);
  g.step(1500);
  assert.equal(g.api.meta.stars,3);assert.equal(g.api.meta.level,2);
  g.click('winHome');assert.equal(g.api.trial().grabs,1);
  const next=game({storage:g.storage});
  assert.equal(next.api.trial().total.won,1);assert.equal(go(next).level,2);
});

test('第七格优先消除。彩虹爪可点槽位和临时区，撤回不会使车辆重复',()=>{
  for(const buffer of [false,true]){
    const g=game(),s=go(g);
    trip(g,0,7,1,2,3,8,17);assert.equal(s.slots.length,4);
    assert.equal(s.charge,2);assert.equal(s.over,false);
    if(buffer)g.click('tool1');
    const car=(buffer?s.buffer:s.slots)[0];
    g.click('power');g.tap(car);
    const alive=[...s.slots,...s.buffer,...s.cars.filter(c=>c.state==='grid')];
    assert.equal(alive.length,9);
    assert.ok(alive.every(c=>c.color!==car.color));
    if(s.history.length)g.click('tool0');
    assert.equal(g.BoardRules.remaining(s),9);
    assert.equal(new Set([...s.slots,...s.buffer,...s.grid.filter(Boolean)]).size,9);
  }
});

test('普通三消只充一格，重开会清空能量，记录中断',()=>{
  const g=game(),s=go(g);trip(g,2,4,15);assert.equal(s.charge,1);
  g.click('power');assert.equal(s.aim,false);
  g.click('gamePause');g.click('reset');
  assert.equal(g.api.state().charge,0);
  const x=g.api.trial().total;assert.equal(x.left,1);assert.equal(x.starts,2);
});

test('槽满与终败分开统计，模拟广告取消、后台、完播、复活和发奖只入账一次',async()=>{
  const g=game();go(g);lose(g);g.click('home');
  assert.equal(g.api.trial().total.lost,1);
  go(g);lose(g);g.click('revive');g.step(600);g.click('adSkip');
  g.click('revive');g.visible(false);g.step(8000);g.visible(true);
  assert.equal(g.api.trial().ads.revive.grant,0);
  g.step(3100);assert.equal(g.api.state().over,false);
  assert.equal(g.api.state().buffer.length,3);
  port(g);
  const {total,ads}=g.api.trial();
  assert.equal(total.starts,2);assert.equal(total.full,2);assert.equal(total.revives,1);
  assert.deepEqual({...ads.revive},{offer:3,start:2,complete:1,cancel:1,grant:1});
  g.click('hTrial');g.click('trialRaw');g.click('trialSummary');
  const [raw,report]=await Promise.all(g.blobs.map(b=>b.text()));
  assert.match(raw,/mlgc-0\.5-t1/);
  assert.match(raw,/"ad_complete","revive","\d+","1",""\r\n/);
  assert.match(report,/"真实收益","未接入"/);
  assert.match(report,/"转化率","33\.3","%","1","3"/);
  assert.equal(g.Trial.csv([['=2+2','A"B']]),'\uFEFF"\'=2+2","A""B"\r\n');
  const coins=g.api.meta.coins;
  g.click('trialClear');assert.equal(g.trial.read().runs.length,0);assert.equal(g.api.meta.coins,coins);
});

test('每日挑战不带订单或技能，模拟激励道具每局只能使用一次，不消耗库存',()=>{
  const g=game();g.api.meta.seenLong=true;g.click('hDaily');g.click('provNo');
  assert.ok(g.isHome());g.api.meta.province='广东';g.click('hDaily');
  const s=g.api.state();
  assert.equal(s.mode,'daily');assert.equal(s.order,null);assert.ok(!g.ids.has('power'));
  g.click('tool3');g.click('pAd');g.step(3200);g.click('tool3');
  assert.equal(s.cap,8);assert.equal(g.api.meta.inv.extra,0);
  assert.equal(g.api.trial().ads.daily_prop.grant,1);assert.ok(g.ids.get('mask').hidden);
});

test('冲刺的连击、道具和跨波换场只算一局，不影响闯关道具与养成',()=>{
  const g=game(),r=startRush(g);
  const before=JSON.stringify([g.api.meta.dex,g.api.meta.inv,g.api.meta.coins]);
  g.step(1800);g.click('tool3');trip(g,0,4,25);
  assert.equal(r.score,150);
  g.step(500);g.click('power');trip(g,7);
  assert.equal(r.combo,2);assert.ok(r.score>=350);
  g.step(3600);assert.equal(r.combo,0);
  trip(g,2,15,16,17,27,29,3,5,6,8,20);
  const score=r.score,remain=r.left;
  trip(g,23);assert.ok(r.score>=score+400);
  g.step(1100);assert.equal(r.wave,2);assert.ok(r.left>=remain-51);
  assert.equal(g.api.state().used.extra,true);
  g.click('tool3');assert.equal(g.api.state().cap,7);
  g.step(60000);assert.ok(r.done);assert.ok(g.ids.has('again'));
  assert.equal(JSON.stringify([g.api.meta.dex,g.api.meta.inv,g.api.meta.coins]),before);
  const x=g.api.trial();assert.equal(x.total.starts,0);assert.equal(x.rush.starts,1);
  assert.equal(x.rush.finished,1);assert.equal(x.rush.best,r.score);
  assert.match(g.Trial.eventsCSV(g.trial.read()),/"rush","1","","finished"/);
  assert.equal(g.storage.getItem('mlgc2_rushBest'),String(r.score));
  g.click('again');assert.equal(g.getRace().score,0);assert.equal(g.api.trial().rush.starts,2);
});

test('冲刺满槽扣五秒，剩余时间不足时立即结算',()=>{
  for(const left of [40000,4000]){
    const g=game(),r=startRush(g);g.step(60000-left);
    trip(g,0,4,2,3,6,7,15);
    assert.equal(r.left,Math.max(0,left-5000));assert.equal(r.done,left<5000);
    g.step(850);
    assert.equal(r.wave,left<5000?1:2);
    assert.equal(g.api.trial().total.full,0);
  }
});

test('暂停、说明、切后台期间冻结倒计时与有效时长',()=>{
  const g=game(),r=startRush(g);g.step(1000);g.click('gamePause');
  g.step(2000);g.click('how');g.step(8000);g.click('gotIt');g.click('resume');
  g.step(1000);g.visible(false);g.step(70000);g.visible(true);g.step(1000);
  assert.equal(r.left,57000);assert.equal(g.api.trial().rush.ms,3000);
  port(g);g.step(62000);assert.ok(g.isHome());assert.equal(g.api.trial().rush.finished,0);
});

test('同一设备按本地自然日记录 D1 / D7，存储被禁时保留本页可导出数据',()=>{
  const g=game();go(g);port(g);
  assert.equal(g.api.trial().d1,'待观察');
  const n=game({storage:g.storage,day:'2026-12-02'});startRush(n);
  assert.equal(n.api.trial().d1,'已回访');
  n.day('2026-12-08');n.tap(n.api.freeCars()[0]);
  assert.equal(n.api.trial().d7,'已回访');assert.equal(n.api.trial().days,3);
  const bad=game({storage:null});go(bad);port(bad);
  assert.ok(bad.trial.read().unavailable);assert.match(bad.Trial.eventsCSV(bad.trial.read()),/"left"/);
});

test('多种竖屏宽高下棋盘、临时区、槽位和技能互不挤占',()=>{
  for(const [w,h] of [[320,520],[375,667],[390,844],[430,932],[490,1190]]){
    const g=game({w,h});g.api.meta.seenLong=true;
    for(const load of [()=>g.api.go(1),()=>g.api.go(21),()=>g.api.daily(2),g.api.rush]){
      load();g.step(800);
      const {H,L}=g.layoutState();
      assert.ok(L.by-10>105*L.k);
      assert.ok(L.by+L.bh+13<L.bufY);
      assert.ok(L.bufY+L.bufH<L.trayY);
      assert.ok(L.trayY+L.trayH<=L.foot-51*L.k+.01);
      assert.ok(L.foot+44*L.k<H);
    }
  }
});

test('90 个样本有七格内可行解，车辆占位正确，每色均可凑三辆',()=>{
  const g=game();
  function check({cfg,cars},name,seed=71){
    const seen=new Set(),counts=Array(7).fill(0);
    assert.ok(cars.length>0,name);
    for(const c of cars){
      assert.equal(c.cells.length,c.len);
      assert.equal(c.cells[0],c.y*cfg.cols+c.x);
      for(const k of c.cells){
        assert.ok(k>=0 && k<cfg.cols*cfg.rows && !seen.has(k),name);
        seen.add(k);
      }
      counts[c.color]++;
    }
    assert.ok(counts.every(n=>n%3===0),name);
    assert.ok(g.botSolvable(cfg,cars,300,g.mulberry32(seed)),name);
  }
  check(g.firstHarbor(),'贝壳港');
  for(let n=2;n<=50;n++)check(g.genLevel(n),'第'+n+'站');
  for(let w=1;w<=12;w++)check(g.rushBoard(w),'第'+w+'波');
  for(let d=1;d<=14;d++)for(const stage of [1,2]){
    const date='2026-12-'+String(d).padStart(2,'0');
    check(g.genDaily(date,stage),date+' / '+stage,(20261200+d)*10+stage);
  }
});
