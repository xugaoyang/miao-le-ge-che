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
const go=g=>{g.click('hMore');g.click('hLevel');return g.api.state();};
const lose=g=>{trip(g,0,1,2,3,4,8,7);g.step(510);};
const port=g=>{g.click('gamePause');g.click('leave');};
const startRush=g=>{g.click('hRush');g.click('startRush');return g.getRace();};

test('首页、图鉴和装扮不产生虚假开局，原存档与道具礼包保留',()=>{
  const storage=new Storage();
  storage.setItem('mlgc2_coins',87);storage.setItem('mlgc2_level',5);
  const g=game({storage});g.step(400);
  for(const [id,back] of [['hHelp','gotIt'],['hTown','tBack'],['hDex','dexClose'],['hWard','wBack'],['hTrial','trialBack']]){
    if(['hDex','hWard','hTrial'].includes(id))g.click('hMore');
    g.click(id);g.click(back);
    if(['hDex','hWard'].includes(id))g.click('moreHome');
    assert.ok(g.isHome());
  }
  assert.equal(g.api.trial().total.starts,0);
  assert.equal(g.api.trial().actions.town_view,1);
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
  g.click('hMore');g.click('hTrial');g.click('trialRaw');g.click('trialSummary');
  const [raw,report]=await Promise.all(g.blobs.map(b=>b.text()));
  assert.match(raw,/mlgc-0\.13-t1/);
  assert.match(raw,/"ad_complete","revive","\d+","1",""\r\n/);
  assert.match(report,/"真实收益","未接入"/);
  assert.match(report,/"转化率","33\.3","%","1","3"/);
  assert.equal(g.Trial.csv([['=2+2','A"B']]),'\uFEFF"\'=2+2","A""B"\r\n');
  const coins=g.api.meta.coins;
  g.click('trialClear');assert.equal(g.trial.read().runs.length,0);assert.equal(g.api.meta.coins,coins);
});

test('每日挑战不带订单或技能，模拟激励道具每局只能使用一次，不消耗库存',()=>{
  const g=game();g.api.meta.seenLong=true;g.click('hMore');g.click('hDaily');g.click('provNo');
  assert.ok(g.isHome());g.api.meta.province='广东';g.click('hMore');g.click('hDaily');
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
    for(const load of [()=>g.api.go(1),()=>g.api.go(21),()=>g.api.daily(2),g.api.rush,...Array.from({length:20},(_,i)=>()=>g.api.rescue(i+1))]){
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

// 固定可复验的解。按行从左到右编号，从 0 开始，空格也占一个编号。
const routes=[
  [0,4,6,7], // 汽笛初响
  [5,9,6,24,23,18,13,8,0,7], // 最后一格
  [6,0,3,12,13,15,17], // 礁石浅滩
  [15,19,26,28,23,18,20,21,16], // 双向街口
  [12,24,13,11,15,17,41,38,2,6,20,26,35,29,28,10,27], // 灯塔围城
  [0,18,23,24,29], // 闪电假日
  [17,16,24,0,3,33,15,2,5,25,26,6,12,14], // 钥匙码头
  [18,1,7,12,24,23,13,19,14,21,0,35,29,2,28,22], // 海雾来信
  [17,24,0,16,6,12,29,4,13,37,40,31,34,28,18,25,27,3,9,15], // 双湾接力
  [12,14,15,17,29,16,6,24,37,47,39,36,41,40,1,44,34,2,18,28,20,19,25,27], // 末班大巴
  [29,28,24,35,0,19,25,27], // 落日飞车
  [29,17,27,12,24,3,13,31,25,9,15], // 鲸尾车站
  [23,18,40,6,29,7,35,28,22,39,2,8,20,1,13,5,19], // 山涧灯影
  [6,34,4,28,24,7,11,10,31,25,30,29,2,26,8], // 彩虹旅店
  [24,17,16,36,12,13,37,25,29,41,39,2,18,34,28,5,45,4,8,35,20,21,27], // 星灯大桥
  [6,11,0,29,17,1,7,16,10,9], // 追浪假期
  [17,24,12,1,37,35,15,7,13,31,40,25,27,29,34,28], // 雾中列车
  [30,12,34,4,43,6,16,17,35,37,31,0,5,33,1,13,23,24,36,25,26,15], // 星砂隧道
  [6,35,18,11,12,23,0,7,29,13,41,19,5,22,4,27,46,24,30,31,10,25,45,26,9,33,36,40,34,14,39,21], // 月光渡口
  [17,41,39,12,13,16,29,15,36,44,1,0,6,46,34,28,2,20,18,19,25,24,4,26,43,37], // 繁星归港
];
function drive(g,keys){
  for(const k of keys){
    assert.equal(g.api.state().over,false,'路径提前结束');
    trip(g,k);
    g.step(3100);
    assert.equal(g.api.state().rolling,false);
  }
}

test('从首页逐站通关，无道具、无复活、无彩虹爪。33 只猫入住，20 站数据进 CSV',async()=>{
  const g=game();
  g.click('hMap');
  assert.match(g.ids.get('dialog').markup,/id="stop2" disabled/);
  g.click('mapHome');g.click('hRescue');
  for(const [i,route] of routes.entries()){
    const s=g.api.state();
    assert.equal(s.mode,'rescue');assert.equal(s.level,i+1);
    drive(g,route);
    assert.equal(s.over,true);assert.equal(s.receipt.stars,3);
    assert.equal(s.moves,route.length);assert.equal(s.grabs,0);assert.equal(s.orders,0);
    assert.ok(s.lanes.every(l=>l.safe));
    const left=s.cars.filter(c=>c.state==='grid').length;
    if(s.lanes.length)assert.ok(left>=4&&s.receipt.swift);
    else assert.equal(left,0);
    if(s.level===6)assert.equal(s.longest,12);
    if(s.level===11)assert.equal(s.longest,15);
    if(s.level===1)assert.equal(left,6);
    g.click('tripNext');
  }
  assert.match(g.ids.get('dialog').markup,/33 \/ 33/);
  assert.equal(g.api.meta.stars,60);assert.equal(g.api.meta.coins,560);
  assert.equal(g.api.meta.level,1);
  const x=g.api.trial();
  assert.equal(x.bestChain,15);assert.equal(x.rescued,33);
  assert.ok(g.api.meta.book.badges.includes('port'));
  assert.equal(x.total.won,20);assert.equal(x.total.full,0);
  assert.equal(x.levels.filter(r=>r.mode==='rescue').length,20);
  g.click('mapHome');g.click('hTown');
  assert.match(g.ids.get('dialog').markup,/居民 33\/33/);
  g.click('tBack');g.click('hMore');g.click('hTrial');g.click('trialRaw');g.click('trialSummary');
  const [raw,summary]=await Promise.all(g.blobs.map(b=>b.text()));
  for(const name of ['cat_rescue','unlock','convoy','first_move','trip_moves','trip_first'])assert.match(raw,new RegExp(name));
  assert.match(raw,/"edition","rescue-0\.13"/);assert.match(summary,/"救援 10","通过率","100"/);
  assert.match(summary,/"最长连锁","15"/);assert.match(summary,/"猫咪上车次数","33"/);
  assert.match(summary,/"快救达成","19"/);assert.equal(x.allSaved,19);
  const back=game({storage:g.storage});
  back.click('hRescue');back.click('day');back.click('stop3');drive(back,routes[2]);
  assert.equal(back.api.state().receipt.bonus,0);
  assert.equal(back.api.meta.stars,60);assert.equal(back.api.meta.coins,560);
  assert.equal(back.api.trial().rescued,34);
  back.click('tripHome');back.click('hMap');assert.match(back.ids.get('dialog').markup,/33 \/ 33/);
});

test('首通二星后可以补星，刷新续站，经典进度独立',()=>{
  const g=game();
  g.api.meta.level=4;
  g.click('hRescue');g.click('tool3');drive(g,routes[0]);
  assert.equal(g.api.meta.stars,2);assert.equal(g.api.meta.coins,20);
  const h=game({storage:g.storage});
  h.click('hRescue');assert.equal(h.api.state().level,2);
  h.click('gamePause');h.click('leave');h.click('hMap');h.click('stop1');
  drive(h,routes[0]);assert.equal(h.api.state().receipt.gain,1);
  assert.equal(h.api.meta.stars,3);assert.equal(h.api.meta.coins,20);
  h.click('tripHome');assert.equal(go(h).level,4);
});

test('闪电车暂停、后台和重开安全，连发时间不计入操作时长',()=>{
  const g=game();
  g.api.rescue(6);const s=g.api.state();
  g.step(500);g.tap(s.grid[0]);g.step(200);assert.equal(s.train,2);
  g.tap(s.grid[18]);g.click('tool3');assert.equal(s.moves,1);assert.equal(s.cap,7);
  g.click('gamePause');g.step(1200);assert.equal(s.train,2);
  g.click('resume');assert.equal(s.train,3);
  g.visible(false);g.step(10000);assert.equal(s.train,3);
  g.visible(true);g.step(2000);
  assert.equal(s.longest,12);assert.equal(s.moves,1);
  assert.equal(s.matches,4);assert.equal(s.slots.length,0);
  assert.equal(g.api.trial().chains,1);assert.ok(g.api.trial().total.ms<2000);
  g.api.rescue(6);const old=g.api.state();
  g.tap(old.grid[0]);g.click('gamePause');g.step(600);g.click('reset');g.step(3000);
  assert.equal(old.train,1);assert.equal(g.api.state().moves,0);
  assert.equal(g.api.trial().chains,1);assert.equal(g.api.trial().total.left,2);
});

test('最后一格只允许自动三消，手动填满正常终败，可模拟复活',()=>{
  const g=game();
  g.api.rescue(2);const s=g.api.state();
  drive(g,[9,4,14,20,15,0]);
  assert.equal(s.slots.length,6);assert.ok(s.grid[1].bolt);
  drive(g,[1]);assert.equal(s.slots.length,7);assert.ok(s.over);
  assert.equal(g.api.trial().total.full,1);g.click('revive');g.step(5100);
  assert.equal(s.over,false);assert.equal(s.revives,1);assert.equal(s.buffer.length,3);
  assert.equal(s.rolling,false);assert.equal(g.api.trial().ads.revive.grant,1);
  g.api.rescue(3);
  drive(g,[23,25,2,17,0,20,24,5,29,3,18]);
  const b=g.api.state();g.tap(b.grid[6]);
  assert.equal(b.slots.length,6);assert.equal(b.rolling,true);
  g.step(1400);assert.equal(b.slots.length,5);assert.equal(b.over,false);
});

test('双向车能从另一头驶出，钥匙解锁，雾车只在出口打开后显色',()=>{
  const g=game();
  g.api.rescue(4);const s=g.api.state(),dual=s.grid[16];
  assert.ok(dual.dual);assert.ok(g.api.blockerOf(dual).car);
  drive(g,[26,20,21]);assert.equal(g.api.blockerOf(dual).dir,2);
  const p=g.targetOf(dual),canvas=g.ids.get('c');
  for(const k of ['pointerdown','pointerup'])canvas.emit(k,{clientX:p.x,clientY:p.y-13});
  assert.equal(dual.state,'grid');
  g.tap(dual);assert.equal(dual.dir,2);assert.equal(dual.state,'slot');
  g.api.rescue(7);const b=g.api.state();
  g.tap(b.grid[14]);assert.equal(b.moves,0);
  drive(g,[24,25,26]);assert.ok(b.key);drive(g,[6,2,14]);
  g.api.rescue(8);const c=g.api.state();
  assert.ok(c.grid[7].mist);drive(g,[1]);assert.equal(c.grid[7].mist,false);
});

test('救援彩虹爪两次三消蓄力，只能抓槽内的颜色，每站限一次',()=>{
  const g=game();g.api.rescue(2);const s=g.api.state();
  drive(g,[9,0,7,15,24,20,14,23]);assert.equal(s.charge,2);
  g.click('power');g.tap(g.api.freeCars()[0]);assert.equal(s.grabs,0);assert.ok(s.aim);
  g.tap(s.slots[0]);assert.equal(s.grabs,1);assert.equal(s.charge,0);
  assert.equal(s.aim,false);g.click('power');assert.equal(s.aim,false);
});

test('首站一步连发再用三步让路，槽内三辆、场上六辆仍可安全通关',()=>{
  const g=game();g.click('hRescue');const s=g.api.state();
  drive(g,[0]);assert.equal(s.matches,1);assert.equal(s.longest,3);
  drive(g,[4,6,7]);assert.equal(s.slots.length,3);assert.equal(s.moves,4);
  assert.equal(s.receipt.left,6);assert.equal(s.receipt.swift,true);
  assert.equal(g.api.meta.rescue[1].guests[0],'泡芙');
  assert.equal(g.api.trial().swift,1);
});

test('先发车保留已救乘客，再救齐才记全救步数、补星和快救章',()=>{
  const g=game();g.api.rescue(5);const s=g.api.state();
  g.click('depart');assert.equal(s.over,false);
  drive(g,routes[4].slice(0,-1));assert.equal(s.lanes.filter(l=>l.safe).length,1);
  g.click('depart');g.step(1700);
  assert.equal(s.receipt.stars,2);assert.equal(s.receipt.partial,true);
  assert.equal(g.api.meta.rescue[5].guests.length,1);
  assert.equal(g.api.meta.rescue[5].moves,null);
  assert.equal(g.api.trial().early,1);
  g.click('tripReplay');drive(g,routes[4]);
  const record=g.api.meta.rescue[5];
  assert.equal(record.moves,routes[4].length);
  assert.equal(record.stars,3);assert.equal(record.swift,true);
  assert.equal(record.guests.length,2);assert.equal(g.api.meta.coins,60);
  assert.equal(g.api.trial().allSaved,1);
  g.click('tripReplay');drive(g,routes[4].slice(0,-1));g.click('depart');
  assert.equal(g.api.meta.rescue[5].guests.length,2);
  assert.equal(g.api.meta.rescue[5].moves,record.moves);
  assert.equal(g.api.meta.stars,3);
});

test('多猫站接到一只再满槽，自动发车且不弹复活广告',()=>{
  const g=game();g.api.rescue(5);
  drive(g,[12,24,13,11,15,17,30,0,18,41,40,4,23]);
  const s=g.api.state(),x=g.api.trial();
  assert.equal(s.slots.length,7);assert.equal(s.departure,'full');
  assert.equal(x.autoDepart,1);assert.equal(x.total.won,1);
  assert.equal(x.total.lost,0);assert.equal(x.ads.revive.offer,0);
  assert.equal(s.receipt.guests.length,1);assert.match(g.ids.get('dialog').markup,/槽满自动发车/);
});

test('救援哨六连发后启用，限一次，只吊黄道未上锁和已显色车辆，不占槽不降星',()=>{
  const g=game();g.api.rescue(3);const s=g.api.state();
  g.click('whistle');assert.equal(s.pickup,false);
  drive(g,[6]);assert.ok(s.ready);assert.equal(s.longest,6);
  g.click('whistle');g.tap(s.grid[0]);assert.equal(s.buffer.length,0);
  assert.ok(g.api.blockerOf(s.grid[13]).car);
  g.tap(s.grid[13]);assert.equal(s.buffer.length,1);assert.equal(s.slots.length,0);
  assert.equal(s.grid[13],null);g.click('whistle');assert.equal(s.pickup,false);
  drive(g,[0,3,12,15,17]);assert.equal(s.receipt.stars,3);
  assert.equal(g.api.trial().whistles,1);
  g.api.rescue(10);const b=g.api.state();drive(g,[6]);
  assert.ok(b.ready);g.click('whistle');
  for(const k of [25,27]){g.tap(b.grid[k]);assert.ok(b.pickup);assert.ok(b.grid[k]);}
  g.click('whistle');assert.equal(b.pickup,false);
});

test('二十张棋盘占位与配色完整，长巴两格同时离场且只进槽一次',()=>{
  const g=game();
  for(let i=1;i<=20;i++){
    g.api.rescue(i);
    const s=g.api.state(),seen=new Set(),counts=Array(7).fill(0);
    for(const c of s.cars){
      counts[c.color]++;
      for(const k of c.cells){
        assert.ok(!seen.has(k)&&k>=0&&k<s.grid.length);
        seen.add(k);assert.equal(c,s.grid[k]);
      }
      if(c.len===2)assert.equal(Math.floor(c.cells[0]/s.cfg.cols),Math.floor(c.cells[1]/s.cfg.cols));
    }
    assert.ok(counts.every(n=>n%3===0));
    assert.ok(!g.api.freeCars().some(c=>c.bolt));
  }
  g.api.rescue(12);const b=g.api.state(),bus=b.grid[13];
  assert.equal(bus,b.grid[14]);drive(g,[12,13]);
  assert.equal(b.grid[13],null);assert.equal(b.grid[14],null);assert.equal(b.slots.length,2);
  g.click('tool0');assert.equal(b.grid[13],bus);assert.equal(b.grid[14],bus);
});

test('v0.6 存档续到星光港，保留 11 个老居民，旧关重玩不再发首通奖',()=>{
  const storage=new Storage();
  const old=Object.fromEntries(Array.from({length:10},(_,i)=>[i+1,{stars:3,moves:2,chain:3}]));
  storage.setItem('mlgc2_rescue06',JSON.stringify(old));
  storage.setItem('mlgc2_stars','30');storage.setItem('mlgc2_coins','280');
  const g=game({storage});
  g.click('hRescue');assert.equal(g.api.state().level,11);port(g);
  g.click('hMap');assert.match(g.ids.get('dialog').markup,/11 \/ 33/);
  assert.match(g.ids.get('dialog').markup,/id="stop12" disabled/);
  g.click('day');g.click('stop1');drive(g,routes[0]);
  assert.equal(g.api.meta.rescue[1].moves,4);
  assert.equal(g.api.meta.coins,280);assert.equal(g.api.meta.stars,30);
  assert.equal(storage.getItem('mlgc2_rescue06'),JSON.stringify(old));
  const back=game({storage});back.click('hMap');assert.match(back.ids.get('dialog').markup,/12 \/ 33/);
});

test('存储不可用时仍能救援、导出新事件及汇总',async()=>{
  const g=game({storage:null});g.click('hRescue');drive(g,routes[0]);g.click('tripHome');
  g.click('hMore');g.click('hTrial');g.click('trialRaw');g.click('trialSummary');
  const [events,summary]=await Promise.all(g.blobs.map(x=>x.text()));
  assert.match(events,/"rescue_left","6"/);assert.match(events,/"swift_rescue","6"/);
  assert.match(events,/"rescue_result","all"/);assert.match(summary,/"快救达成","1"/);
  assert.match(summary,/"真实收益","未接入"/);
});

test('小镇在空档中不算开局，入住首次发星，建造、昼夜、抚摸、日期与合影都能重载',()=>{
  const g=game();
  g.click('hTown');g.click('lot');g.click('build');assert.equal(g.api.meta.town.built.length,0);
  assert.equal(g.api.trial().total.starts,0);
  g.click('tBack');g.click('hTown');g.click('tPet');drive(g,routes[0]);
  assert.equal(g.api.state().receipt.extra,4);
  g.click('tripTown');assert.match(g.ids.get('dialog').markup,/★ 7 /);
  g.click('actor0');g.click('tPet');g.click('tLight');g.click('lot');g.click('build');g.click('build');
  assert.equal(g.api.meta.town.built.length,2);
  assert.equal(g.api.meta.stars,0);
  assert.equal(g.api.meta.book.pets['泡芙'],2);
  assert.equal(g.api.trial().actions.town_build,2);
  assert.equal(g.api.trial().actions.town_pet,2);
  g.click('tBack');g.click('tripNext');drive(g,routes[1]);g.click('tripHome');
  const h=game({storage:g.storage,day:'2026-12-04'});
  h.click('hTown');assert.match(h.ids.get('dialog').markup,/建筑 2\/6/);
  assert.equal(h.api.meta.book.light,'moon');
  h.click('tAlbum');h.click('resident0');
  assert.match(h.ids.get('dialog').markup,/2026-12-01 入住/);
  h.click('albumReturn');h.click('photoList');assert.ok(h.ids.has('photo0'));assert.ok(!h.ids.has('photo1'));
  h.click('photoBack');h.click('albumBack');h.click('tBack');
  h.api.rescue(1);drive(h,routes[0]);
  assert.equal(h.api.state().receipt.extra,0);assert.equal(h.api.meta.book.arrivals['泡芙'],'2026-12-01');
  assert.equal(h.api.trial().actions.guest_new,2);
  assert.equal(h.api.trial().total.starts,3);
});

test('主线三星及快救可独立建完 18 栋，区域奖励不重复，三个地区可切换',()=>{
  const g=game();
  for(const [i,route] of routes.entries()){
    g.api.rescue(i+1);drive(g,route);
  }
  g.click('tripHome');g.click('hTown');
  assert.match(g.ids.get('dialog').markup,/★ 150 /);
  for(let i=0;i<3;i++){
    g.click('district'+i);g.click('lot');
    for(let j=0;j<6;j++)g.click('build');
    assert.equal(g.api.meta.town.area,i+1);
  }
  assert.equal(g.api.meta.stars,0);assert.equal(g.api.meta.book.spent,90);
  assert.equal(g.api.meta.coins,1560);assert.equal(g.api.trial().actions.town_build,18);
  const h=game({storage:g.storage});h.click('hTown');h.click('district0');h.click('district2');
  assert.match(h.ids.get('dialog').markup,/全部建成/);assert.match(h.ids.get('dialog').markup,/★ 0 /);
  h.click('tAlbum');h.click('photoList');
  for(let i=0;i<6;i++)assert.ok(h.ids.has('photo'+i));
});

test('旧版 v0.7 已建建筑、居民、勋章不丢，换图后不继承步数，也不编造入住日期',()=>{
  const st=new Storage();
  const before=JSON.stringify({1:{stars:3,swift:true,moves:4,guests:['泡芙']},
    5:{stars:2,guests:['米粒'],moves:21,chain:3}});
  st.setItem('mlgc2_rescue07',before);
  st.setItem('mlgc2_stars','2');
  st.setItem('mlgc2_town','{"area":0,"built":[0]}');
  const g=game({storage:st});g.click('hTown');
  assert.match(g.ids.get('dialog').markup,/★ 7 /);
  assert.equal(g.api.meta.rescue[5].moves,undefined);
  assert.equal(g.api.meta.rescue[1].moves,4);
  g.click('lot');g.click('build');g.click('tAlbum');g.click('resident4');
  assert.match(g.ids.get('dialog').markup,/日期未记录/);
  g.click('albumReturn');g.click('resident5');g.click('meet');drive(g,routes[4]);
  assert.equal(g.api.state().receipt.bonus,0);assert.equal(g.api.state().receipt.extra,4);
  assert.equal(g.api.trial().actions.rescue_retry,1);
  const h=game({storage:st});h.click('hTown');
  assert.match(h.ids.get('dialog').markup,/★ 8 /);
  assert.equal(h.api.meta.town.built.length,2);
  assert.equal(st.getItem('mlgc2_rescue07'),before);
});

test('提前发车结算显示尚未入住的名字，选择曝光每局一次，回头补救不重复发奖',()=>{
  const g=game();g.api.rescue(5);drive(g,routes[4].slice(0,6));
  assert.equal(g.api.state().decision.moves,6);
  g.click('depart');g.step(1600);
  assert.match(g.ids.get('dialog').markup,/回去接柚子/);
  assert.equal(g.api.trial().actions.decision_continue,0);
  g.click('tripReplay');drive(g,routes[4]);assert.equal(g.api.state().receipt.extra,4);
  const x=g.api.trial();
  assert.equal(x.actions.decision_shown,2);
  assert.equal(x.actions.decision_continue,1);
  assert.equal(x.actions.rescue_retry,1);
  assert.equal(x.actions.guest_new,2);
  assert.match(g.Trial.eventsCSV(g.trial.read()),/"rescue_retry","result"/);
  assert.match(g.Trial.summaryCSV(g.trial.read()),/"出现发车选择","2"/);
  g.click('tripReplay');drive(g,routes[4].slice(0,6));g.click('depart');g.step(1600);
  assert.doesNotMatch(g.ids.get('dialog').markup,/还在等你/);
  assert.equal(g.api.state().receipt.extra,0);
});

test('每日委托轮换 8 张可解棋盘，每日仅领一次，不解锁主线，重开和跨天按开局日结算',()=>{
  const g=game();g.click('hRescue');drive(g,routes[0]);g.click('tripTown');
  const levels=new Set();
  for(let i=0;i<8;i++){
    const date='2026-12-0'+(i+1);
    g.api.setToday(date);g.step(1100);g.click('tMail');g.click('tJob');
    const s=g.api.state();levels.add(s.level);
    assert.equal(s.mode,'errand');assert.equal(s.job.from,'泡芙');assert.equal(s.job.date,date);
    if(i===0){
      g.click('gamePause');g.click('reset');
      assert.equal(g.api.state().job.date,date);
      assert.equal(g.api.state().mode,'errand');
      g.api.setToday('2026-12-02');
    }
    drive(g,routes[s.level-1]);
    assert.equal(g.api.meta.book.days[date],s.level);assert.equal(g.api.state().receipt.fresh,true);
    assert.equal(!!g.api.state().receipt.decor,i<7);
    g.click('errandBack');
    if(i!==0){
      assert.match(g.ids.get('dialog').markup,/id="tJob" disabled/);
      g.click('tJob');assert.ok(g.ids.has('tBack'));
    }
  }
  assert.equal(levels.size,8);
  assert.equal(g.api.meta.coins,20);assert.equal(g.api.meta.stars,3);
  assert.equal(Object.keys(g.api.meta.rescue).length,1);
  assert.equal(g.api.trial().actions.errand_start,9);
  assert.equal(g.api.trial().actions.errand_complete,8);
  assert.equal(g.api.trial().trips,1);assert.equal(g.api.trial().rescued,1);
  assert.match(g.ids.get('dialog').markup,/★ 23 /);
  const h=game({storage:g.storage,day:'2026-12-08'});h.click('hTown');
  assert.match(h.ids.get('dialog').markup,/id="tJob" disabled/);
  h.day('2026-12-09');h.step(1250);
  assert.doesNotMatch(h.ids.get('dialog').markup,/id="tJob" disabled/);
  h.click('tBack');h.click('hRescue');assert.equal(h.api.state().level,2);
});

test('仅逛小镇不算开局或开局回访，明细和汇总保留行为，清空不影响建设',()=>{
  const g=game();g.click('hRescue');drive(g,routes[0]);g.click('tripHome');
  const h=game({storage:g.storage,day:'2026-12-02'});
  h.click('hTown');h.click('lot');h.click('build');h.click('actor0');h.click('tBack');
  const x=h.api.trial();
  assert.equal(x.total.starts,1);assert.equal(x.days,1);assert.equal(x.d1,'待观察');
  assert.equal(x.townD1,'已回访');assert.equal(x.townD7,'待观察');
  assert.match(h.Trial.summaryCSV(h.trial.read()),/"首玩后 D1 进镇","已回访"/);
  assert.match(h.Trial.eventsCSV(h.trial.read()),/"town_pet","泡芙"/);
  assert.match(h.Trial.summaryCSV(h.trial.read()),/"进入小镇","1"/);
  assert.ok(h.trial.clear());
  const a=game({storage:g.storage});a.click('hTown');assert.equal(a.api.meta.town.built.length,1);
  assert.equal(a.api.trial().total.starts,0);assert.equal(a.api.meta.book.pets['泡芙'],1);
});

test('v0.8 同源快照升级，保留步数、居民、建设、使用记录和累计天数，旧快照不变',()=>{
  const storage=new Storage(),old=JSON.stringify({
    rescue:{1:{stars:3,swift:true,guests:['泡芙'],moves:4},5:{stars:2,guests:['米粒'],moves:19}},
    coins:87,stars:2,town:{area:0,built:[0]},
    book:{arrivals:{泡芙:'2026-11-19',米粒:'2026-11-21'},pets:{泡芙:7},days:{'2026-11-21':2},spent:3,light:'moon'}
  });
  storage.setItem('mlgc2_progress08',old);
  const g=game({storage});
  assert.equal(g.api.meta.rescue[5].moves,19);
  g.click('hTown');assert.equal(g.api.meta.book.light,'moon');g.click('tLight');
  assert.equal(g.ids.get('tName').textContent,'米粒 · 怕生');
  assert.match(g.ids.get('tTalk').textContent,/柚子/);
  const h=game({storage});
  assert.equal(h.api.meta.coins,87);assert.equal(h.api.meta.stars,2);
  assert.equal(h.api.meta.town.built.length,1);
  assert.equal(h.api.meta.book.light,'sun');
  assert.equal(h.api.meta.book.spent,3);
  assert.equal(h.api.meta.book.pets.泡芙,7);
  assert.equal(h.api.meta.book.days['2026-11-21'],2);
  assert.equal(storage.getItem('mlgc2_progress08'),old);
  assert.ok(storage.getItem('mlgc2_progress11'));
});
test('主动发车主推下一站，槽满主推补救，已入住不再催；从小镇补齐只解锁一次合影',()=>{
  const g=game(),modal=()=>g.ids.get('dialog').markup;
  g.api.rescue(5);drive(g,routes[4].slice(0,6));g.click('depart');g.step(1700);
  assert.match(modal(),/class="btn primary" id="tripNext"/);
  assert.match(modal(),/等柚子/);
  g.click('tripReplay');drive(g,[12,24,13,11,15,17,30,0,18,41,40,4,23]);
  assert.match(modal(),/class="btn primary" id="tripReplay">回去接柚子/);
  assert.doesNotMatch(modal(),/id="debut"/);
  g.click('tripTown');assert.equal(g.ids.get('hello').hidden,false);
  assert.equal(g.ids.get('recall').hidden,false);
  g.click('recall');assert.equal(g.api.state().level,5);
  drive(g,routes[4]);assert.match(modal(),/灯塔之约/);
  assert.equal(g.api.meta.coins,60);
  assert.equal(g.api.trial().actions.photo_unlocked,1);
  assert.equal(g.api.trial().actions.town_recall,1);
  assert.equal(g.api.trial().actions.rescue_reunited,1);
  assert.match(g.Trial.eventsCSV(g.trial.read()),/"rescue_missing","柚子"/);
  g.click('tripTown');assert.equal(g.ids.get('recall').hidden,true);
  g.click('tBack');g.click('tripReplay');drive(g,routes[4]);
  assert.doesNotMatch(modal(),/id="debut"/);
  g.click('tripReplay');drive(g,[12,24,13,11,15,17,30,0,18,41,40,4,23]);
  assert.match(modal(),/class="btn primary" id="tripNext"/);
  assert.doesNotMatch(modal(),/回去接柚子/);
  assert.equal(g.api.trial().actions.photo_unlocked,1);
  assert.match(g.Trial.summaryCSV(g.trial.read()),/"首次解锁合影","1"/);
});
test('首页来信直达委托，跨日刷新，累计七份奖励可间断领取；已完成只回镇',()=>{
  const g=game();assert.equal(g.ids.has('hLetter'),false);
  assert.equal(g.ids.has('hDaily'),false);
  g.click('hRescue');drive(g,routes[0]);g.click('tripHome');
  const gifts=['海风彩旗','花园风车','星光灯串','专属问候','金色相框','星星巴士','流星夜景'];
  for(const [i,gift] of gifts.entries()){
    const day='2026-12-'+String(1+i*2).padStart(2,'0');
    g.api.setToday(day);g.click('hLetter');
    const s=g.api.state();assert.equal(s.mode,'errand');assert.equal(s.job.date,day);
    drive(g,routes[s.level-1]);assert.equal(s.receipt.decor,gift);
    g.click('jobHome');g.click('hLetter');
    assert.ok(g.ids.has('tBack'));assert.match(g.ids.get('dialog').markup,/id="tJob" disabled/);
    g.click('tBack');
  }
  const h=game({storage:g.storage});
  assert.equal(Object.keys(h.api.meta.book.days).length,7);
  assert.equal(h.api.trial().actions.letter_open,7);
  assert.equal(h.api.trial().actions.errand_complete,7);
  assert.equal(h.api.trial().trips,1);
  assert.match(h.Trial.eventsCSV(h.trial.read()),/"letter_open","home"/);
});
test('路牌只能预览，再确认才扣建设星；相册与来信可切换回操作区',()=>{
  const g=game(),hidden=id=>g.ids.get(id).hidden;
  g.click('hRescue');drive(g,routes[0]);g.click('tripTown');
  g.click('actor0');assert.equal(hidden('hello'),false);
  g.click('lot');assert.equal(hidden('construction'),false);
  assert.equal(g.api.meta.town.built.length,0);assert.equal(g.api.meta.stars,3);
  g.click('build');assert.equal(g.api.meta.town.built.length,1);
  g.click('tMail');assert.equal(hidden('mission'),false);assert.equal(hidden('construction'),true);
  g.click('tAlbum');g.click('resident0');g.click('meet');
  assert.equal(hidden('hello'),false);
  g.click('tMail');g.click('tJob');
  assert.equal(g.api.state().mode,'errand');
  assert.match(g.Trial.eventsCSV(g.trial.read()),/"letter_open","town"/);
});

test('v0.10 两个首站入口共用进度，鱼干、车身和居民同源保存，v0.9 快照不被覆盖',()=>{
  const g=game();g.click('hPuff');drive(g,routes[0]);
  g.click('tripTown');g.click('build');g.click('build');
  const old=g.storage.getItem('mlgc2_progress11');
  const storage=new Storage();storage.setItem('mlgc2_progress09',old);
  const h=game({storage});h.click('hTown');h.click('fishShop');h.click('fishShop');
  assert.equal(h.api.meta.book.fish,true);
  assert.equal(h.api.trial().actions.souvenir,1);
  h.click('tBack');h.click('hBus');h.click('paint1');h.click('paint2');h.click('garageBack');
  const j=game({storage});
  assert.equal(j.api.meta.book.paint,1);assert.equal(j.api.meta.book.fish,true);
  assert.equal(j.api.meta.town.built.length,2);assert.equal(j.api.meta.rescue[1].moves,4);
  assert.equal(storage.getItem('mlgc2_progress09'),old);
  j.click('hRescue');assert.equal(j.api.state().level,2);
  const fresh=game();fresh.click('hWait');assert.equal(fresh.api.state().level,1);
});

test('车道与锁车预览不移动或显色，按住钥匙也能看路线，解锁只记一次',()=>{
  const g=game();g.api.rescue(19);const s=g.api.state();
  const mist=s.cars.filter(c=>c.mist).length;
  g.click('lane1');assert.equal(s.focus.lit.size,5);g.step(250);
  g.tap(s.grid[9],430);g.tap(s.grid[26],350);
  assert.equal(s.moves,0);assert.equal(s.slots.length,0);assert.equal(s.key,false);
  assert.equal(s.cars.filter(c=>c.mist).length,mist);
  drive(g,[24,25,26]);assert.equal(s.key,true);g.tap(s.grid[9],320);
  const {actions}=g.api.trial();
  assert.equal(actions.lock_preview,2);assert.equal(actions.lane_preview,1);
  assert.equal(actions.unlock_before_full,1);
  const summary=g.Trial.summaryCSV(g.trial.read());
  assert.match(summary,/预览锁车/);assert.match(summary,/首次槽满前开锁/);
});

function moonlight(g,count=24){
  const s=g.api.state();
  for(const k of [11,18,36,6,0,29,23,28,'p3',17,7,41,'p5',19,35,5,22,12,24,30,3,31,14,4].slice(0,count)){
    if(typeof k==='string'){
      g.click('power');g.tap(s.slots.find(c=>c.color===+k[1]));if(s.aim)g.click('power');
    }else g.tap(s.grid[k]);
    g.step(1200);
  }
}
test('第 19 站回看保留满槽棋盘、红锁与阻挡关系，回看不重复曝光，失败重开和补救分开',()=>{
  const g=game();g.api.rescue(19);const s=g.api.state();
  moonlight(g);
  assert.equal(s.moves,23);assert.equal(s.slots.length,7);assert.equal(s.receipt,undefined);
  assert.match(g.ids.get('dialog').markup,/阿布前面还挡 1 辆车/);
  g.click('inspectLoss');g.step(240);
  assert.equal(s.review.key,s.grid[26]);assert.equal(s.review.ahead.length,1);
  assert.equal(s.review.ahead[0],s.grid[25]);assert.equal(s.review.locks.length,2);
  assert.ok(s.review.lit.has(s.grid[21]));g.tap(s.grid[25]);assert.equal(s.moves,23);
  g.click('reviewBack');assert.equal(s.review,null);
  assert.equal(g.api.trial().ads.revive.offer,1);
  g.click('inspectLoss');g.click('reviewRetry');
  assert.equal(g.api.state().level,19);assert.equal(g.api.state().moves,0);
  const x=g.api.trial();assert.equal(x.actions.loss_review,2);assert.equal(x.actions.retry_after_fail,1);
  assert.equal(x.actions.rescue_retry,0);assert.equal(x.total.lost,1);assert.equal(x.total.starts,2);
});

test('无锁的满槽回看仍能模拟复活，后台不会提前发奖',()=>{
  const g=game();g.api.rescue(2);drive(g,[9,4,14,20,15,0,1]);
  const s=g.api.state();g.click('inspectLoss');g.step(250);assert.ok(!s.review.key);
  g.click('reviewBack');g.click('revive');g.visible(false);g.step(5100);assert.equal(s.over,true);
  g.visible(true);g.step(3200);assert.equal(s.revives,1);assert.equal(s.over,false);
  assert.equal(g.api.trial().ads.revive.grant,1);assert.equal(s.review,null);
});

function enterCode(g,code){
  g.click('hMore');g.click('hFriend');
  g.ids.get('friendCode').value=code;g.click('friendGo');
}
test('七位约战码验位，未开放也可玩，重开不串入主线或发放奖励',async()=>{
  const g=game();
  enterCode(g,'<svg>');
  const enter=code=>{g.ids.get('friendCode').value=code;g.click('friendGo');};
  for(const bad of ['1010049','010042','000001','200001','1050170','2050179']){
    enter(bad);assert.match(g.ids.get('inviteHint').textContent,/挑战码不对/);
  }
  assert.equal(g.api.trial().total.starts,0);
  const before=JSON.stringify(g.api.meta),saved=g.storage.getItem('mlgc2_progress11');
  enter('1050179');const s=g.api.state();
  assert.equal(s.level,5);assert.equal(s.standard,true);assert.equal(s.cap,7);
  for(const id of ['tool0','tool1','tool2','tool3'])assert.ok(!g.ids.has(id));
  assert.ok(g.ids.has('power'));
  drive(g,routes[4]);assert.match(g.ids.get('dialog').markup,/打成平手/);
  g.click('tripCard');assert.match(g.ids.get('dialog').markup,/1050179/);
  g.click('cardBack');g.click('tripReplay');assert.equal(g.api.state().target,17);
  drive(g,routes[4].filter((_,i)=>i!==7));
  assert.match(g.ids.get('dialog').markup,/少走 1 步/);
  assert.equal(JSON.stringify(g.api.meta),before);
  assert.equal(g.storage.getItem('mlgc2_progress11'),saved);
  assert.equal(g.api.trial().actions.friend_start,2);
  assert.equal(g.api.trial().actions.friend_finish,2);
  assert.equal(g.api.trial().total.starts,0);assert.equal(g.api.trial().rescued,0);
  g.click('tripHome');g.click('hMore');g.click('hTrial');g.click('trialRaw');g.click('trialSummary');
  assert.match(await g.blobs[0].text(),/"duel","5"/);
  assert.match(await g.blobs[1].text(),/"好友挑战接齐","2"/);
  const h=game({storage:g.storage});h.click('hRescue');
  assert.equal(h.api.state().level,1);assert.equal(h.api.state().target,undefined);
});
test('七格满槽不展示复活、提示或广告，暂停重开保留标准挑战',()=>{
  const g=game();enterCode(g,'1020105');
  g.click('gamePause');g.click('reset');assert.ok(g.api.state().standard);
  drive(g,[9,4,14,20,15,0,1]);
  assert.equal(g.api.state().over,true);
  for(const id of ['revive','hintRetry','matcha'])assert.ok(!g.ids.has(id));
  assert.equal(g.api.trial().ads.revive.offer,0);
  g.click('retry');assert.equal(g.api.state().target,10);
  assert.equal(g.api.state().cap,7);assert.ok(!g.ids.has('tool3'));
});
test('旧码与加格成绩只展示自由救援卡，不发标准码',()=>{
  const g=game();enterCode(g,'050176');
  assert.equal(g.api.state().standard,false);
  drive(g,routes[4]);assert.match(g.ids.get('dialog').markup,/旧码参考/);
  g.click('tripCard');assert.doesNotMatch(g.ids.get('dialog').markup,/1050179|copyInvite/);
  g.click('cardBack');g.click('tripHome');
  g.api.rescue(5);g.click('tool3');drive(g,routes[4]);
  assert.equal(g.api.state().receipt.stars,2);
  g.click('tripCard');assert.match(g.ids.get('dialog').markup,/自由救援/);
  assert.doesNotMatch(g.ids.get('dialog').markup,/1050179|copyInvite/);
  g.click('cardBack');g.click('tripReplay');drive(g,routes[4]);
  g.click('tripCard');assert.match(g.ids.get('dialog').markup,/1050179/);
});
test('长按退车松手不扣次数，退车后乘客和开锁进度保留',()=>{
  const g=game();g.api.rescue(10);drive(g,[12,14,15,17,29,16]);
  const s=g.api.state(),btn=g.ids.get('tool0');
  btn.emit('pointerdown',{isPrimary:true});g.step(310);
  assert.equal(s.returning.cells[0],16);assert.equal(g.api.trial().actions.return_preview,1);
  btn.emit('pointerup');btn.click();assert.ok(!s.used.undo);assert.ok(!s.returning);
  g.click('tool0');assert.ok(s.grid[16]);assert.ok(s.lanes[0].safe);
  g.click('depart');g.step(1800);assert.equal(s.receipt.stars,2);
  assert.equal(s.receipt.guests[0][1],'小雪');
  g.api.rescue(7);drive(g,[24,25,26]);g.click('tool0');
  const t=g.api.state();assert.ok(t.key&&t.grid[26].key);
  assert.notEqual(g.api.blockerOf(t.grid[14]).car,t.grid[14]);
});
test('合影预告按首次实际显示计一次，回访显示最佳步数，重开不重复收集',()=>{
  const g=game();g.api.rescue(5);drive(g,routes[4].slice(0,6));g.step(1700);
  assert.equal(g.api.state().memory.name,'灯塔之约');
  assert.equal(g.api.trial().actions.photo_preview,1);
  drive(g,routes[4].slice(6,-1));trip(g,27);g.step(550);g.step(1000);assert.equal(g.api.state().receipt.photo,1);
  g.click('tripReplay');drive(g,routes[4].slice(0,6));g.step(1600);
  assert.equal(g.api.state().best,17);assert.ok(!g.api.state().memory);
  assert.equal(g.api.trial().actions.photo_preview,1);
});
test('剩一格时按需提示安全的蓝星车，关闭后不再指路，局内不自动出车',()=>{
  const g=game(),path=[9,4,14,20,15,0];g.api.rescue(2);drive(g,path);
  assert.ok(!g.api.state().suggestion);drive(g,[1]);g.click('hintRetry');
  drive(g,path);const s=g.api.state();
  assert.equal(s.slots.length,6);assert.equal(s.suggestion,s.grid[5]);
  assert.equal(g.api.trial().actions.safe_hint,1);g.click('hintOff');g.step(300);
  assert.ok(!s.suggestion);drive(g,[5]);assert.equal(s.slots.length,3);
  assert.equal(s.over,false);
});
test('v0.10 迁移只清除换图站的步数与连发，旧快照原样保留',()=>{
  const storage=new Storage(),r={stars:3,moves:20,swift:true,chain:6,guests:[[2,'豆花',6]]};
  const old=JSON.stringify({rescue:{5:{stars:3,moves:17},15:r,20:{stars:2,moves:29,chain:7}},stars:8,coins:79,
    town:{area:0,built:[]},book:{arrivals:{},pets:{},days:{},spent:0,light:'auto'}});
  storage.setItem('mlgc2_progress10',old);
  const g=game({storage}),a=g.api.meta.rescue;
  assert.equal(a[5].moves,17);assert.ok(a[15].swift);
  assert.equal(a[15].guests[0][1],'豆花');
  for(const n of [15,20]){assert.equal(a[n].chain,undefined);assert.equal(a[n].moves,undefined);}
  g.api.rescue(15);drive(g,routes[14]);assert.equal(storage.getItem('mlgc2_progress10'),old);
  assert.equal(game({storage}).api.meta.rescue[15].moves,routes[14].length);
});


test('三地建满才用余星换涂装，切换原景、流星夜景和重复换色不重复扣星',()=>{
  const g=game();const m=g.api.meta;
  m.town={area:3,built:[]};m.book.days=Object.fromEntries(Array.from({length:7},(_,i)=>['2026-10-0'+(i+1),2]));
  m.rescue[1]={stars:3,guests:['泡芙']};m.rescue[2]={stars:3,guests:['团子']};
  m.book.spent=15;g.click('hBus');g.click('exchange');
  assert.ok(!m.book.starBus);g.click('garageBack');
  m.book.spent=10;g.click('hBus');g.click('exchange');
  assert.equal(m.book.spent,14);assert.equal(m.book.starBus,true);
  assert.ok(!g.ids.has('exchange'));g.click('paint0');g.click('paint3');g.click('garageBack');
  assert.equal(m.book.spent,14);assert.equal(m.book.paint,3);
  g.click('hTown');g.click('tAlbum');g.click('photoList');assert.ok(g.ids.has('photo0'));
  assert.ok(!m.book.meteors);g.click('meteorSwitch');
  assert.equal(game({storage:g.storage}).api.meta.book.meteors,true);
  g.click('meteorSwitch');assert.equal(m.book.meteors,false);
});

test('从结算逛镇回来保存成绩卡，归入原局，不多算一次游戏或广告',()=>{
  const g=game();g.click('hRescue');drive(g,routes[0]);g.click('tripTown');
  g.click('tBack');g.click('tripCard');
  g.ids.get('recordArt').toDataURL=()=>'data:image/png;base64,';
  g.click('saveRecord');g.click('cardBack');
  const x=g.api.trial();
  assert.equal(x.actions.card_save,1);assert.equal(x.total.starts,1);
  assert.equal(x.total.won,1);assert.equal(x.actions.town_view,1);
  assert.equal(x.ads.revive.offer,0);
});

test('小屏双向车短划可选出口，长按释放不出车',()=>{
  const g=game({w:320,h:568});g.api.rescue(4);const s=g.api.state();
  drive(g,[26,20,21]);const car=s.grid[16],p=g.targetOf(car),canvas=g.ids.get('c');
  g.tap(car,340);assert.equal(car.state,'grid');
  const {W,H,L}=g.layoutState();
  const at=delta=>({clientX:p.x*320/W,clientY:(p.y+L.cell*delta)*568/H});
  canvas.emit('pointerdown',at(-.21));canvas.emit('pointerup',at(.24));
  assert.equal(car.state,'slot');assert.equal(car.dir,2);
});

test('退回闪电车时保留落点，下一次出车才重新跟随',()=>{
  const g=game();g.api.rescue(3);drive(g,[0,1,2,3,4,5,6]);
  const s=g.api.state(),last=s.history.filter(c=>c.state==='slot').at(-1);
  assert.ok(last.bolt);g.click('tool0');g.step(1300);
  assert.equal(s.grid[8],last);assert.equal(s.rolling,false);
  assert.equal(s.moves,7);
});

test('发车区高至少 44 CSS 像素，与头像和棋盘分离，接猫前后棋盘不移动',()=>{
  for(const [w,h] of [[320,520],[320,568],[375,667],[390,844],[430,932]]){
    const g=game({w,h});
    for(const n of [5,10,15,19,20]){
      g.api.rescue(n);
      const {L,H}=g.layoutState();
      assert.ok(L.departH*h/H>=44);
      assert.ok(L.departTop>=104*L.k&&L.departTop+L.departH<=L.by-10);
      if(n===5){
        assert.ok(g.ids.get('depart').hidden);
        drive(g,routes[4].slice(0,6));
        assert.equal(g.ids.get('depart').hidden,false);
        assert.equal(g.layoutState().L.by,L.by);
      }
    }
  }
});

test('第 5 站不同点击频率均在第 6 步显示合影目标，底部插画单独计数',()=>{
  for(const interval of [300,500,800,1850]){
    const g=game();g.api.rescue(5);
    const s=g.api.state();
    for(const k of routes[4]){
      trip(g,k);g.step(20);
      if(s.moves===6){
        assert.equal(s.decision.moves,6);
        assert.ok(s.memory.shown&&s.buses.length);
        assert.ok(!s.memory.at);
        assert.equal(g.ids.get('depart').hidden,false);
      }
      g.step(interval-20);
      while(s.rolling)g.step(20);
    }
    const x=g.api.trial().actions,csv=g.Trial.eventsCSV(g.trial.read());
    assert.equal(s.receipt.photo,1);
    assert.equal(x.photo_eligible,1);assert.equal(x.photo_goal,1);
    assert.match(csv,/"photo_goal","immediate"/);
    assert.ok(csv.indexOf('"photo_goal"')<csv.indexOf('"decision_continue"'));
    assert.match(g.Trial.summaryCSV(g.trial.read()),/"合影目标显示","1"/);
  }
});

test('第 5 站先送米粒不误记底部插画，累计接齐后不重复曝光，标准约战也不展示',()=>{
  const g=game();g.api.rescue(5);
  for(const k of routes[4].slice(0,6)){trip(g,k);g.step(300);}
  g.click('depart');g.step(1800);
  const x=g.api.trial().actions;
  assert.equal(x.photo_goal,1);assert.equal(x.photo_preview,0);
  assert.match(g.ids.get('dialog').markup,/回去接柚子/);
  g.click('tripReplay');drive(g,routes[4]);g.click('tripReplay');drive(g,routes[4].slice(0,6));
  assert.equal(g.api.trial().actions.photo_goal,2);
  assert.ok(!g.api.state().memory);
  const h=game();enterCode(h,'1050179');drive(h,routes[4].slice(0,6));
  assert.ok(!h.api.state().memory);
  assert.doesNotMatch(h.Trial.eventsCSV(h.trial.read()),/photo_goal|photo_eligible/);
});

test('未开双锁重试短暂展示路线，点车收起，无动作不计步，手动重开不误触发',()=>{
  const g=game();g.api.rescue(19);
  g.click('gamePause');g.click('reset');assert.ok(!g.api.state().focus);
  moonlight(g);g.click('retry');g.step(900);let s=g.api.state();
  assert.equal(s.focus.key,s.grid[26]);assert.equal(s.focus.locks.length,2);
  assert.equal(s.focus.ahead.length,2);assert.equal(s.moves,0);assert.equal(s.key,false);
  assert.ok(g.ids.get('quickInfo').hidden);
  g.tap(s.grid[24]);assert.equal(s.focus,null);assert.equal(s.moves,1);
  assert.ok(!g.ids.get('quickInfo').hidden);
  const a=g.api.trial().actions;
  assert.equal(a.lock_retry,1);assert.equal(a.lock_guide,1);assert.equal(a.lock_preview,0);
  g.click('gamePause');g.click('reset');moonlight(g);g.click('retry');g.step(1000);g.step(2400);
  assert.ok(!g.api.state().focus);assert.equal(g.api.state().moves,0);
  assert.equal(g.api.trial().actions.lock_guide,2);
});

test('月光渡口提示按局面变化，灰色三消与移出建议都可执行，不自动消耗',()=>{
  const g=game();g.api.rescue(19);moonlight(g);g.click('hintRetry');g.step(1100);
  const s=g.api.state();assert.ok(s.focus.auto);
  moonlight(g,20);
  assert.equal(s.moves,19);assert.equal(s.suggestion,s.grid[3]);assert.ok(!s.slotAdvice);
  drive(g,[3,31,14]);assert.equal(s.moves,22);assert.equal(s.slots.length,6);
  assert.ok(!s.suggestion);assert.match(s.slotAdvice,/当前明车凑不成三辆.*移出 3 辆/);
  assert.ok(!s.used.pop);g.step(300);assert.equal(g.api.trial().actions.slot_help,1);
  g.click('tool1');g.step(1000);assert.equal(s.buffer.length,3);assert.equal(s.slots.length,3);
  assert.ok(!s.slotAdvice);assert.equal(s.used.pop,true);
});

test('临时区的蓝车可以直接三消，提示不能误判为无车，点后释放两个车位',()=>{
  const g=game();g.api.rescue(2);drive(g,[9,4,14,20,15,0,1]);g.click('hintRetry');
  const s=g.api.state();drive(g,[15,20,4,14]);g.click('tool1');drive(g,[0,9,24,7,23,5]);
  assert.ok(s.suggestion&&s.buffer.includes(s.suggestion));
  assert.equal(s.suggestion.color,1);assert.ok(!s.slotAdvice);
  g.tap(s.suggestion);g.step(1500);assert.equal(s.slots.length,4);assert.equal(s.buffer.length,2);
});

test('v0.11 存档沿用棋盘、步数和相册，v0.13 继续游戏不清空进度',()=>{
  const storage=new Storage(),previous={rescue:{15:{stars:3,swift:true,guests:['豆花','茉莉','阿福'],moves:24,chain:6},
    20:{stars:3,swift:true,guests:['流星','月饼','晚安'],moves:26,chain:7}},stars:6,coins:83,
    town:{area:0,built:[]},book:{arrivals:{晚安:'2026-11-30'},pets:{晚安:2},days:{},spent:0}};
  storage.setItem('mlgc2_progress11',JSON.stringify(previous));
  const g=game({storage});g.api.rescue(1);drive(g,routes[0]);const h=game({storage});
  for(const n of [15,20])assert.deepEqual(JSON.parse(JSON.stringify(h.api.meta.rescue[n])),previous.rescue[n]);
  assert.equal(h.api.meta.book.pets.晚安,2);assert.equal(h.api.meta.coins,103);
  assert.equal(h.api.meta.stars,9);
});

test('第 19 站标准约战失败重开不附带钥匙指路、提示或主线事件',()=>{
  const g=game();enterCode(g,'1190323');moonlight(g);
  assert.equal(g.api.state().standard,true);assert.ok(!g.ids.has('hintRetry'));
  g.click('retry');g.step(600);
  assert.ok(!g.api.state().focus);assert.ok(!g.api.state().hints);
  assert.equal(g.api.state().target,32);assert.ok(!g.ids.has('tool1'));
  assert.doesNotMatch(g.Trial.eventsCSV(g.trial.read()),/lock_retry|lock_guide|slot_help/);
});

test('第 5 站结算返回小镇再回来，合影和提示事件不会重复',()=>{
  const g=game();g.api.rescue(5);drive(g,routes[4]);
  const before=g.api.trial().actions;
  assert.equal(before.photo_goal,1);assert.equal(before.photo_unlocked,1);
  g.click('tripTown');g.click('tBack');g.step(1000);
  assert.ok(g.ids.has('tripNext'));
  for(const name of ['photo_eligible','photo_goal','photo_unlocked','photo_preview'])
    assert.equal(g.api.trial().actions[name],before[name]);
});

test('未绘制就结束的合影选择只记有机会，不误报实际曝光',()=>{
  const g=game();g.api.rescue(5);drive(g,routes[4].slice(0,5));
  trip(g,17);g.click('depart');g.step(1650);
  assert.equal(g.api.trial().actions.photo_eligible,1);
  assert.equal(g.api.trial().actions.photo_goal,0);
  assert.equal(g.api.trial().actions.photo_preview,0);
  assert.ok(g.api.state().receipt.partial);
});

test('双湾能沿车头找到第二层挡路车，点车收起，点猫按当前棋盘重算',()=>{
  const g=game();g.api.rescue(9);
  const s=g.api.state(),colors=s.cars.map(c=>[c.color,c.fog,c.state]);
  const cells=set=>[...set].map(c=>c.cells[0]).sort((a,b)=>a-b);
  g.step(100);g.step(100);
  assert.equal(g.api.trial().actions.bay_guide,1);
  assert.equal(s.focus.auto,true);assert.equal(s.focus.lane.name,'布丁');
  assert.deepEqual(cells(s.focus.support),[31,34,37,40]);
  assert.deepEqual(cells(s.focus.exits),[24,29,37,40]);
  assert.equal(s.moves,0);assert.equal(s.slots.length,0);
  g.step(3200);assert.equal(s.focus,null);
  g.click('lane1');assert.deepEqual(s.cars.map(c=>[c.color,c.fog,c.state]),colors);
  trip(g,37);assert.equal(s.focus,null);g.step(400);g.click('lane1');
  assert.deepEqual(cells(s.focus.exits),[24,29,31,40]);
  assert.equal(s.moves,1);assert.equal(s.slots.length,1);
  assert.equal(g.api.trial().actions.lane_preview,2);
});

test('各站点猫预览不显色、不发车，绿勾都能驶出，红锁和双向车也遵循当前规则',()=>{
  const g=game();
  for(let n=1;n<=20;n++){
    g.api.rescue(n);
    const s=g.api.state(),snapshot=()=>s.cars.map(c=>[c.state,c.dir,c.color,c.fog,c.cells.join('/')]);
    const old=snapshot();
    for(const [i,l] of s.lanes.entries()){
      g.click('lane'+i);g.step(100);
      assert.equal(s.focus.lane,l);assert.ok(s.focus.exits.size);
      for(const c of s.focus.exits)assert.ok(g.api.freeCars().includes(c));
      for(const c of s.focus.support)assert.equal(s.focus.lit.has(c),false);
    }
    assert.deepEqual(old,snapshot());assert.equal(s.moves,0);assert.equal(s.slots.length,0);
  }
});

test('主线称号只发一次，成绩卡选择和摘下可跨刷新保留',()=>{
  const g=game();g.api.rescue(1);drive(g,routes[0]);
  assert.equal(g.api.meta.book.title,'guard');assert.equal(g.api.trial().actions.title_earned,1);
  g.click('tripCard');g.click('chooseTitle');g.click('badge-guard');g.click('titlesBack');
  assert.equal(g.api.meta.book.title,'');g.click('cardBack');g.click('tripReplay');drive(g,routes[0]);
  assert.equal(g.api.trial().actions.title_earned,1);assert.equal(g.api.meta.book.title,'');
  const h=game({storage:g.storage});h.click('hMore');h.click('hTitles');
  h.click('badge-guard');h.click('titlesBack');
  assert.equal(game({storage:g.storage}).api.meta.book.title,'guard');
});

test('短间隔五组三消和两次最后一格在结算前生效，闪电车连发不冒充连消',async()=>{
  const g=game();g.api.rescue(19);const s=g.api.state();
  for(const k of routes[18]){
    trip(g,k);
    for(let i=0;s.rolling&&i<60;i++)g.step(130);
    g.step(230);
  }
  assert.equal(s.closeCalls,2);assert.ok(s.peakCombo>=5);
  assert.equal(s.over,true);assert.equal(g.api.trial().actions.clutch_clear,2);
  assert.deepEqual([...g.api.meta.book.badges].sort(),['clutch','combo','gold','guard']);
  g.step(3200);g.click('tripHome');g.click('hMore');g.click('hTrial');
  g.click('trialRaw');g.click('trialSummary');
  const [raw,summary]=await Promise.all(g.blobs.map(b=>b.text()));
  assert.match(raw,/"title_earned","clutch"/);assert.match(raw,/"peak_combo"/);
  assert.match(summary,/"最后一格三消","2"/);assert.match(summary,/"新称号","4"/);
  const train=game();train.api.rescue(11);drive(train,routes[10]);
  assert.equal(train.api.state().longest,15);assert.ok(train.api.meta.book.badges.includes('combo'));
  const slow=game();slow.api.rescue(3);drive(slow,routes[2]);
  assert.ok(slow.api.state().longest>=5);assert.ok(slow.api.state().peakCombo<5);
  assert.ok(!slow.api.meta.book.badges.includes('combo'));
});

test('约战不自动展示双湾答案，不写入主线称号',()=>{
  const g=game();enterCode(g,'1090203');g.step(200);
  const s=g.api.state();assert.ok(s.standard);assert.equal(s.level,9);
  assert.ok(!s.focus);drive(g,routes[8]);assert.ok(s.receipt);
  assert.equal(g.api.meta.book.badges,undefined);
  assert.equal(g.api.trial().actions.title_earned,0);assert.equal(g.api.trial().actions.bay_guide,0);
});

test('第 15 站用退车后即使全救也拿不到金牌，提前发车不授予全救称号',()=>{
  const g=game();g.api.rescue(15);
  trip(g,routes[14][0]);g.step(900);g.click('tool0');g.step(500);
  drive(g,routes[14]);assert.equal(g.api.state().receipt.stars,2);
  assert.ok(!g.api.meta.book.badges.includes('gold'));
  const h=game();h.api.rescue(5);drive(h,routes[4].slice(0,6));h.click('depart');
  assert.ok(h.api.state().receipt.partial);assert.ok(!h.api.meta.book.badges.includes('guard'));
});

test('明信片按猫和本地日期累计，同日不重复，连续三天换卡，断签保留上张卡',()=>{
  const g=game();g.api.rescue(1);drive(g,routes[0]);g.click('tripTown');
  g.click('actor0');g.click('tPet');g.step(600);g.click('tNote');
  assert.match(g.ids.get('dialog').markup,/泡芙的明信片/);g.click('noteBack');
  const first=g.api.meta.book.care.泡芙;
  assert.equal(first.streak,1);assert.equal(first.note.days,1);assert.equal(g.api.trial().actions.postcard_new,1);
  for(const day of [2,3,5]){
    const h=game({storage:g.storage,day:'2026-12-0'+day});
    h.click('hTown');h.click('actor0');h.step(450);h.click('tPet');
    const care=h.api.meta.book.care.泡芙;
    assert.equal(care.streak,day===5?1:day);
    assert.equal(care.note.days,day>=3?3:1);
    assert.equal(h.api.trial().actions.postcard_new,day>=3?2:1);
    assert.equal(Object.keys(h.api.meta.book.days).length,0);
    h.click('tNote');h.click('noteBack');h.click('tBack');
  }
});

test('暂停分别控制音乐和音效，记忆音量与总静音，四区各有曲目',()=>{
  const g=game();
  for(const [i,track] of ['晴空湾的午后','轮渡切分音','晚风小夜曲','给星星的信'].entries()){
    g.api.rescue(5*i+1);g.click('gamePause');
    assert.ok(g.ids.get('dialog').markup.includes(track));g.click('resume');
  }
  g.click('gamePause');g.click('effectsSwitch');
  const vol=g.ids.get('musicVol');vol.value='62';vol.oninput();
  g.click('resume');g.click('gameAudio');
  const h=game({storage:g.storage});h.api.rescue(1);h.click('gamePause');
  assert.equal(h.ids.get('musicVol').value,62);
  assert.equal(h.ids.get('musicSwitch')['aria-pressed'],'false');
  h.click('resume');h.click('gameAudio');h.click('gamePause');
  assert.equal(h.ids.get('musicSwitch')['aria-pressed'],'true');
  assert.equal(h.ids.get('effectsSwitch')['aria-pressed'],'false');
});
