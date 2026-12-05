const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const fs=require('fs');
(async()=>{
 const out={};
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 for (const w of ['day','night','rain']) {
   const p=await b.newPage(); await p.setViewport({width:1280,height:720});
   const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errs.push(m.text().slice(0,200));});
   await p.goto(`http://127.0.0.1:8123/index.html?q=high&w=${w}`,{waitUntil:'networkidle0'});
   await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
   await wait(900);
   await p.screenshot({path:`review/mode-${w}-title.png`});
   await p.evaluate(()=>{window.__game.game.begin();});
   await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:20000});
   await p.keyboard.down('KeyW'); await wait(2200);
   const st=await p.evaluate(()=>window.__game.snapshot());
   const we=await p.evaluate(()=>({
     name:window.__game.weather.name,
     grip:window.__game.boat.gripMul,
     spot:window.__game.boat.spot.intensity,
     deck:window.__game.boat.deckLight.intensity,
     nav:window.__game.boat.navMats.map(m=>m.emissiveIntensity).slice(0,4),
     lamp:window.__game.game.gates[0].lampMat.emissiveIntensity,
     rain:window.__game.weather.rain.mesh.visible,
     env:window.__game.scene.environmentIntensity,
     exposure:window.__game.renderer.toneMappingExposure,
     fog:window.__game.scene.fog.near+'-'+window.__game.scene.fog.far,
     bloom:window.__game.weather.bloom.strength,
   }));
   const perf=await p.evaluate(async()=>{
     let frames=0;const t0=performance.now();
     await new Promise(res=>{const tick=()=>{frames++;if(performance.now()-t0<3000)requestAnimationFrame(tick);else res();};requestAnimationFrame(tick);});
     const el=performance.now()-t0;const s=window.__game.snapshot();
     return {fps:+(frames/el*1000).toFixed(1),drawCalls:s.drawCalls,triangles:s.triangles};
   });
   await p.screenshot({path:`review/mode-${w}-run.png`});
   await p.keyboard.up('KeyW');
   out[w]={st:{mode:st.mode,speed:st.speedKmh,time:st.timeLeft,collisions:st.collisions},we,perf,errs};
   await p.close();
 }
 fs.writeFileSync('review/modes.json',JSON.stringify(out,null,2));
 console.log(JSON.stringify(out,null,2));
 await b.close();
})();
