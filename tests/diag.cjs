const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const logs=[]; p.on('pageerror',e=>logs.push('ERR '+e.message)); p.on('console',m=>{if(m.type()==='error')logs.push(m.text().slice(0,300));});
 await p.goto('http://127.0.0.1:8123/index.html?q=low',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:60000});
 const s0=await p.evaluate(()=>{window.__game.game.begin();return window.__game.snapshot();});
 await wait(1000);
 const s1=await p.evaluate(()=>window.__game.snapshot());
 await wait(3000);
 const s2=await p.evaluate(()=>window.__game.snapshot());
 console.log(JSON.stringify({s0:{mode:s0.mode,c:s0.countdownT,sim:s0.simTime},s1:{mode:s1.mode,c:s1.countdownT,sim:s1.simTime},s2:{mode:s2.mode,c:s2.countdownT,sim:s2.simTime},logs},null,2));
 await b.close();
})();
