const puppeteer = require('puppeteer-core');
const CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
(async()=>{
 const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const page=await browser.newPage();
 await page.setViewport({width:1280,height:720,deviceScaleFactor:1});
 await page.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await page.waitForFunction('window.__boot && window.__boot.ready === true',{timeout:30000});
 await page.evaluate(()=>{ window.__game.game.hud.hide(); window.__game.game.hud.hideTitle(); });
 await page.evaluate(()=>{ window.__game.game.begin(); });
 await page.waitForFunction('window.__game.snapshot().mode === "running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,600));
 const info=await page.evaluate(()=>{
   const u=window.__game.water.mesh.material.uniforms;
   const hex=(c)=>'#'+c.getHexString();
   return {deep:hex(u.uDeep.value), mid:hex(u.uMid.value), shallow:hex(u.uShallow.value), foam:hex(u.uFoam.value),
     fogNear:u.uFogNear.value, fogFar:u.uFogFar.value, fogColor:hex(u.uFogColor.value),
     hasUv:!!window.__game.water.mesh.geometry.attributes.uv,
     uvSample:[...window.__game.water.mesh.geometry.attributes.uv.array.slice(0,8)],
     count:window.__game.water.mesh.geometry.attributes.position.count};
 });
 await page.screenshot({path:'review/w0-default.png'});
 await page.evaluate(()=>{const u=window.__game.water.mesh.material.uniforms;u.uFogNear.value=99999;u.uFogFar.value=999999;});
 await new Promise(r=>setTimeout(r,200));
 await page.screenshot({path:'review/w1-nofog.png'});
 await page.evaluate(()=>{const u=window.__game.water.mesh.material.uniforms;const d=u.uDeep.value.clone();u.uFoam.value.copy(d);u.uMid.value.copy(d);u.uShallow.value.copy(d);});
 await new Promise(r=>setTimeout(r,200));
 await page.screenshot({path:'review/w2-soliddeep.png'});
 console.log(JSON.stringify(info,null,2));
 await browser.close();
})();
