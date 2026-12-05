const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:8140/index.html?q=high&track=redstone',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 await p.evaluate(()=>{window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:20000});
 await p.keyboard.down('KeyW');
 await wait(2500);
 const perf=await p.evaluate(async()=>{
   const g=window.__game; const s=g.snapshot();
   let frames=0; const t0=performance.now();
   await new Promise(res=>{const tick=()=>{frames++; if(performance.now()-t0<5000) requestAnimationFrame(tick); else res();};requestAnimationFrame(tick);});
   const el=performance.now()-t0;
   const gl=g.renderer.getContext(); const d=gl.getExtension('WEBGL_debug_renderer_info');
   return {fps:+(frames/el*1000).toFixed(1), drawCalls:s.drawCalls, triangles:s.triangles, simTime:s.timeLeft, speed:s.speedKmh,
     renderer:d?gl.getParameter(d.UNMASKED_RENDERER_WEBGL):'?', quality:g.quality};
 });
 await p.screenshot({path:'review/gpu-driving.png'});
 await p.keyboard.up('KeyW');
 console.log(JSON.stringify({perf,errs},null,2));
 await b.close();
})();
