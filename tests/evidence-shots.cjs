const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720,deviceScaleFactor:1});
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 // hero framing (title camera, HUD visible, overlay hidden)
 await p.evaluate(()=>{window.__game.game.hud.hideTitle();});
 await wait(1200);
 await p.screenshot({path:'out/cmp/_hero_full.png'});
 // drive frame
 await p.evaluate(()=>{window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:20000});
 await p.keyboard.down('KeyW');
 await wait(3200);
 await p.screenshot({path:'out/cmp/_drive_full.png'});
 await p.keyboard.up('KeyW');
 // mid-course detail: autopilot (corrected steering) stepped, then render one frame
 const state=await p.evaluate(()=>{
   const g=window.__game, api=g.key;
   const norm=a=>{while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a;};
   api('KeyW',true); let steer=0,boost=false,snap=g.snapshot(),sim=0;
   while(snap.t<0.42&&sim<60){
     const aim=g.aimPoint(0.02);
     const desired=Math.atan2(aim.x-snap.pos.x, aim.z-snap.pos.z);
     const diff=norm(desired-snap.heading);
     const want=diff>0.035?1:diff<-0.035?-1:0;
     if(want!==steer){if(steer===1)api('KeyA',false);if(steer===-1)api('KeyD',false);if(want===1)api('KeyA',true);if(want===-1)api('KeyD',true);steer=want;}
     const wb=Math.abs(diff)<0.13&&snap.nitro>0.34&&snap.speedKmh>28;
     if(wb!==boost){api('ShiftLeft',wb);boost=wb;}
     g.step(0.15);sim+=0.15;snap=g.snapshot();
   }
   api('KeyW',false);if(steer===1)api('KeyA',false);if(steer===-1)api('KeyD',false);if(boost)api('ShiftLeft',false);
   return {t:snap.t,speed:snap.speedKmh,mode:snap.mode};
 });
 await wait(700);
 await p.screenshot({path:'out/cmp/_detail_full.png'});
 console.log(JSON.stringify(state));
 await b.close();
})();
