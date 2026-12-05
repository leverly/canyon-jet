const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 await p.evaluate(()=>{window.__game.game.hud.hideTitle();window.__game.game.hud.hide();});
 await wait(1200);
 await p.screenshot({path:'review/boat-hero.png'});
 await p.evaluate(()=>{window.__game.game.begin();window.__game.game.hud.hide();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:20000});
 await p.keyboard.down('KeyW'); await wait(2600);
 await p.screenshot({path:'review/boat-run.png'});
 await p.keyboard.up('KeyW');
 console.log('ok');
 await b.close();
})();
