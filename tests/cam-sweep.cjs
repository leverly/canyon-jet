const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const poses=[
 {name:'A',dist:7.0,height:2.3,lateral:-1.6,lookAhead:6.5,lookY:1.9},
 {name:'B',dist:7.6,height:2.6,lateral:-1.7,lookAhead:6.8,lookY:2.0},
 {name:'C',dist:8.4,height:2.5,lateral:-1.8,lookAhead:6.5,lookY:2.0},
 {name:'D',dist:9.2,height:3.0,lateral:-1.7,lookAhead:7.0,lookY:2.05},
 {name:'E',dist:7.0,height:2.8,lateral:-1.4,lookAhead:6.0,lookY:1.7},
];
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html?q=high',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:90000});
 const out=[];
 for(const pose of poses){
   await p.evaluate((pose)=>{ window.__game.photo({t:0.42,lateral:0,headingOffset:0.08,speed:18}); window.__game.game.photoCamParams=pose; },pose);
   await wait(1300);
   const box=await p.evaluate(()=>window.__game.boatScreenBox());
   await p.screenshot({path:`review/ref-pose-${pose.name}.png`});
   out.push({pose,box});
 }
 console.log(JSON.stringify(out,null,2));
 await b.close();
})();
