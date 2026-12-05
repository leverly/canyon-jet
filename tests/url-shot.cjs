const puppeteer=require('puppeteer-core');
(async()=>{
 const url=process.argv[2], out=process.argv[3]||'review/url.png';
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto(url,{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,700));
 await p.screenshot({path:out});
 console.log('shot',out);
 await b.close();
})();
