const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,300));
 const info=await p.evaluate(()=>{
   const w=window.__game.water.mesh;
   return {calls:window.__game.renderer.info.render.calls, uuid:w.uuid, parent:w.parent&&w.parent.type,
     pos:w.position.toArray(), scale:w.scale.toArray(), visible:w.visible,
     matUuid:w.material.uuid, geoSame:w.geometry.uuid,
     inScene:!!w.parent};
 });
 await p.evaluate(()=>{window.__game.water.mesh.material.visible=false;});
 await new Promise(r=>setTimeout(r,300));
 await p.screenshot({path:'review/u1-matvisiblefalse.png'});
 const calls2=await p.evaluate(()=>window.__game.renderer.info.render.calls);
 await p.evaluate(()=>{window.__game.water.mesh.material.visible=true; window.__game.water.mesh.position.y=6; window.__game.water.mesh.updateMatrix();});
 await new Promise(r=>setTimeout(r,300));
 await p.screenshot({path:'review/u2-raised.png'});
 await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   window.__game.water.mesh.position.y=0; window.__game.water.mesh.updateMatrix();
   window.__game.water.mesh.material=new THREE.MeshBasicMaterial({color:0xff0000});
 });
 await new Promise(r=>setTimeout(r,300));
 await p.screenshot({path:'review/u3-red.png'});
 console.log(JSON.stringify({info,calls2},null,2));
 await b.close();
})();
