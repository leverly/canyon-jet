const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,600));
 const info=await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   const g=window.__game;
   const sky=g.scene.children.find(o=>o.geometry&&o.geometry.type==='SphereGeometry');
   const calls0=g.renderer.info.render.calls;
   sky.material=new THREE.MeshBasicMaterial({color:0xff00ff,side:THREE.BackSide,depthTest:false,depthWrite:false,fog:false});
   sky.material.needsUpdate=true;
   return {found:!!sky, calls0, skyPos:sky.position.toArray(), radius:sky.geometry.parameters.radius, far:g.camera.far, visible:sky.visible};
 });
 await new Promise(r=>setTimeout(r,1200));
 await p.screenshot({path:'review/iso-sky-magenta.png'});
 console.log(JSON.stringify(info));
 await b.close();
})();
