const puppeteer=require('puppeteer-core');
const fs=require('fs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const [,,out,t,lateral,heading]=process.argv;
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 const info=await p.evaluate((t,lateral,heading)=>window.__game.photo({t:Number(t)||0.42,lateral:Number(lateral)||0,headingOffset:Number(heading)||0.06}),[t,lateral,heading]);
 await wait(2400);
 const bbox=await p.evaluate(()=>window.__game.boatScreenBox());
 await p.screenshot({path:out});
 fs.writeFileSync(out.replace(/\.png$/,'.json'),JSON.stringify({info,bbox},null,2));
 console.log(JSON.stringify({info,bbox}));
 await b.close();
})();
