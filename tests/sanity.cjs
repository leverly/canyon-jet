const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errs.push(m.text().slice(0,200));});
 await p.goto('http://127.0.0.1:8123/index.html?q=high&w=day',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 await p.evaluate(()=>window.__game.game.begin());
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:20000});
 await p.keyboard.down('KeyW'); await wait(2200); await p.keyboard.up('KeyW');
 const s=await p.evaluate(()=>window.__game.snapshot());
 console.log(JSON.stringify({mode:s.mode,speed:s.speedKmh,t:s.t,errs}));
 await b.close();
})();
