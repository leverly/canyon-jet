const puppeteer=require('puppeteer-core');
const fs=require('fs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 const info=await p.evaluate(()=>window.__game.photo({t:0.42,lateral:0,headingOffset:0.08,speed:10}));
 await wait(900);
 const matte=await p.evaluate(()=>window.__game.matte(true));
 await wait(700);
 const bbox=await p.evaluate(()=>window.__game.boatScreenBox());
 await p.screenshot({path:'review/ref-matte.png'});
 fs.writeFileSync('review/ref-matte.json',JSON.stringify({info,matte,bbox},null,2));
 console.log(JSON.stringify({info,matte,bbox}));
 await b.close();
})();
