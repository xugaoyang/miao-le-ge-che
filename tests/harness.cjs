// Full game script in a deterministic DOM and clock. Optional real canvas for snapshot tests.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const code=html.split('<script>')[1].split('</script>')[0];
class Storage{
  map=new Map();
  get length(){return this.map.size;}
  key(i){return [...this.map.keys()][i];}
  getItem(k){return this.map.get(k)??null;}
  setItem(k,v){this.map.set(k,String(v));}
  removeItem(k){this.map.delete(k);}
}
function game({surface=null,storage=new Storage(),w=390,h=844,ratio=1,day='2026-12-01'}={}){
  let ms=1000,wall=+new Date(day+'T12:00:00'),raf,idx=0;
  const noop=()=>{},grad={addColorStop:noop},blobs=[],jobs=new Map(),ids=new Map();
  const ctx=surface?surface.getContext('2d'):new Proxy({createLinearGradient:()=>grad,createRadialGradient:()=>grad},{get:(o,k)=>o[k]??noop});
  function schedule(fn,delay,loop=false){
    jobs.set(++idx,{at:ms+delay,fn,period:loop?delay:0});return idx;
  }
  function step(n=16.67){
    const end=ms+n;
    while(true){
      const [id,job]=[...jobs].sort((a,b)=>a[1].at-b[1].at)[0]||[];
      if(!job||job.at>end)break;
      ms=job.at;if(job.period)job.at+=job.period;else jobs.delete(id);job.fn();
    }
    ms=end;if(!doc.hidden)raf(ms);
  }
  function el(name){
    const children=[],handlers={};
    return {id:name,dataset:{},style:{},isConnected:true,classList:{add:noop,remove:noop,toggle:noop},hidden:name==='mask',
      setAttribute(k,v){this[k]=v;},getContext:()=>ctx,getBoundingClientRect:()=>({width:w,height:h,left:0,top:0}),
      set innerHTML(text){
        this.markup=text;
        for(const child of children){child.isConnected=false;ids.delete(child.id);}
        children.length=0;
        for(const m of text.matchAll(/\bid="([\w-]+)"/g))this.appendChild(el(m[1]));
      },
      get innerHTML(){return this.markup;},
      get width(){return surface?.width??w*ratio;},get height(){return surface?.height??h*ratio;},
      set width(v){if(surface&&name==='c')surface.width=v;},
      set height(v){if(surface&&name==='c')surface.height=v;},
      appendChild(child){children.push(child);ids.set(child.id,child);},remove:noop,
      querySelector:()=>el('preview'),querySelectorAll:()=>[],
      addEventListener:(k,f)=>(handlers[k]??=[]).push(f),emit:(k,e={})=>(handlers[k]||[]).forEach(fn=>fn(e)),
      click(){if(this.onclick)this.onclick();else this.emit('click');}};
  }
  for(const [,id] of html.split('<script>')[0].matchAll(/\bid="([\w-]+)"/g))ids.set(id,el(id));
  const doc=Object.assign(el('document'),{body:el('body'),hidden:false,createElement:el,querySelector:s=>ids.get(s.slice(1))||null});
  class Clock extends Date{constructor(...a){super(...(a.length?a:[wall+ms]));}static now(){return wall+ms;}}
  const env={...el('window'),document:doc,localStorage:storage,Date:Clock,devicePixelRatio:ratio,navigator:{},
    Blob,URL:{createObjectURL:b=>{blobs.push(b);return 'blob:test';},revokeObjectURL:noop},alert:assert.fail,confirm:()=>true,
    setTimeout:schedule,setInterval:(f,d)=>schedule(f,d,true),clearTimeout:i=>jobs.delete(i),clearInterval:i=>jobs.delete(i),
    performance:{now:()=>ms},requestAnimationFrame:f=>{raf=f;}};
  env.window=env;
  const i=code.lastIndexOf('})();');
  const expose='window.debug={homeOf,targetOf,trial,Trial,BoardRules,genLevel,genDaily,botSolvable,mulberry32,rushBoard,firstHarbor,levelStars,checkEnd,showHome,getRace:()=>race,layoutState:()=>({W,H,L}),isHome:()=>home};';
  vm.runInNewContext(code.slice(0,i)+expose+code.slice(i),env,{filename:'index.html'});
  const api=env.mlgc;
  function click(id){assert.ok(ids.has(id),'missing #'+id);ids.get(id).click();}
  function tap(c,hold=0){
    assert.ok(c,'expected a car');
    const p=env.debug.targetOf(c), {W,H}=env.debug.layoutState();
    const pos={clientX:p.x*w/W,clientY:p.y*h/H};
    ids.get('c').emit('pointerdown',pos);if(hold)step(hold);ids.get('c').emit('pointerup',pos);
  }
  return {...env.debug,api,ids,storage,step,click,tap,blobs,now:()=>ms,
    day:d=>{wall=+new Date(d+'T12:00:00');},
    visible:v=>{doc.hidden=!v;doc.emit('visibilitychange');},emit:env.emit};
}
module.exports={game,Storage};
