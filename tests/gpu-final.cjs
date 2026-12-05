const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errs.push(m.text().slice(0,200));});
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 await wait(1200);
 await p.screenshot({path:'review/final-title.png'});
 await p.click('#start-btn');
 await wait(1200);
 await p.screenshot({path:'review/final-intro.png'});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:20000});
 await p.keyboard.down('KeyW');
 await wait(2200);
 await p.keyboard.down('ShiftLeft');
 await wait(1800);
 await p.screenshot({path:'review/final-driving.png'});
 await p.keyboard.up('ShiftLeft');
 await p.keyboard.up('KeyW');
 // speed the run to a finish using the public simulation + input path
 const run=await p.evaluate(()=>{
   const g=window.__game; const api=g.key;
   const norm=a=>{while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a;};
   api('KeyW',true); let steer=0,boost=false,snap=g.snapshot(),sim=0;
   while(snap.mode==='running'&&sim<130){
     const aim=g.aimPoint(0.018);
     const desired=Math.atan2(aim.x-snap.pos.x, aim.z-snap.pos.z);
     const diff=norm(desired-snap.heading);
     const want=diff>0.035?1:diff<-0.035?-1:0;
     if(want!==steer){if(steer===1)api('KeyA',false);if(steer===-1)api('KeyD',false);if(want===1)api('KeyA',true);if(want===-1)api('KeyD',true);steer=want;}
     const wb=Math.abs(diff)<0.13&&snap.nitro>0.34&&snap.speedKmh>28;
     if(wb!==boost){api('ShiftLeft',wb);boost=wb;}
     g.step(0.15); sim+=0.15; snap=g.snapshot();
   }
   api('KeyW',false); if(steer===-1)api('KeyA',false); if(steer===1)api('KeyD',false); if(boost)api('ShiftLeft',false);
   return {mode:snap.mode,reason:snap.finishReason,score:snap.score,gates:snap.gatesCleared,sim};
 });
 await wait(900);
 await p.screenshot({path:'review/final-results.png'});
 console.log(JSON.stringify({run,errs},null,2));
 await b.close();
})();
