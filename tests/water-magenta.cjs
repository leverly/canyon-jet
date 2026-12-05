const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const logs=[]; p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')logs.push(m.text().slice(0,600));}); p.on('pageerror',e=>logs.push('PAGEERR '+e.message));
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{const THREE=window.__game.scene.children[0].constructor; window.__game.game.hud.hide(); window.__game.game.hud.hideTitle(); window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,500));
 const diag=await p.evaluate(()=>{
   const w=window.__game.water.mesh; const m=w.material;
   return {visible:w.visible, y:w.position.y, renderOrder:w.renderOrder, side:m.side, transparent:m.transparent,
     depthWrite:m.depthWrite, depthTest:m.depthTest, program:!!m.program, drawRange:w.geometry.drawRange,
     indexCount:w.geometry.index?w.geometry.index.count:null, matType:m.type};
 });
 await p.screenshot({path:'review/w3-beforemagenta.png'});
 await p.evaluate(()=>{
   const w=window.__game.water.mesh;
   const M=w.material.constructor; // ShaderMaterial ctor unavailable; use MeshBasicMaterial from scene
   const basic = new (Object.getPrototypeOf(window.__game.scene).constructor === Object ? Object : Object)();
 });
 // use three from module scope via dynamic import
 await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   window.__game.water.mesh.material=new THREE.MeshBasicMaterial({color:0xff00ff, side:THREE.DoubleSide});
 });
 await new Promise(r=>setTimeout(r,300));
 await p.screenshot({path:'review/w4-magenta.png'});
 console.log(JSON.stringify({diag,logs},null,2));
 await b.close();
})();
