const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errs.push(m.text().slice(0,200));});
 await p.goto('http://127.0.0.1:8123/index.html?q=high&w=day',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 await wait(900); await p.screenshot({path:'review/keyart-title.png'});
 await p.click('#ref-btn'); await wait(500); await p.screenshot({path:'review/reference-viewer.png'});
 await p.click('#ref-close'); await wait(300);
 await p.click('#start-btn'); await wait(1200); await p.keyboard.down('KeyW'); await wait(2000); await p.keyboard.up('KeyW');
 await p.screenshot({path:'review/keyart-game.png'});
 console.log(JSON.stringify({errs}));
 await b.close();
})();
