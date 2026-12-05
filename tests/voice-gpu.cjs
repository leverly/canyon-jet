const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const args=process.argv[2]==='gpu'
   ? ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']
   : ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio'];
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const logs=[]; p.on('console',m=>{if(m.type()==='error')logs.push(m.text().slice(0,200));}); p.on('pageerror',e=>logs.push('ERR '+e.message));
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await wait(6000);
 const info=await p.evaluate(()=>{
   const g=window.__game;
   const gl=g.renderer.getContext(); const d=gl.getExtension('WEBGL_debug_renderer_info');
   return {voicesReady:g.game.audio.voicesReady, voiceKeys:Object.keys(g.game.audio.voices||{}),
     renderer:d?gl.getParameter(d.UNMASKED_RENDERER_WEBGL):'?', mode:g.snapshot().mode,
     drawCalls:g.snapshot().drawCalls, triangles:g.snapshot().triangles};
 });
 console.log(JSON.stringify({info,logs},null,2));
 await p.screenshot({path:process.argv[2]==='gpu'?'review/gpu-high.png':'review/voice-check.png'});
 await b.close();
})();
