const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone',{waitUntil:'networkidle0'});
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
 const fs=require('fs');
 const prev = fs.existsSync('review/perf.json') ? JSON.parse(fs.readFileSync('review/perf.json','utf8')) : {};
 const out = { device: 'Apple M3 Pro, macOS 15.5, Chrome 141 headless (ANGLE Metal)',
   high: { viewport:'1280x720', quality:'high (shadows 2048 PCF, bloom 0.18, grade, SMAA, rock detail, cube reflections, jump decks)',
           fps: perf.fps, draw_calls: perf.drawCalls, triangles: perf.triangles,
           method:'5s requestAnimationFrame count while driving; window.__game.renderer.info after composer' },
   software_rasterizer: prev.software_rasterizer,
   budget_notes: 'DPR capped by quality; vegetation/rocks instanced; boat merged by material; walls 1 mesh per side.' };
 fs.writeFileSync('review/perf.json', JSON.stringify(out,null,2));
 console.log(JSON.stringify({perf,errs},null,2));
 await b.close();
})();
