const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,500));
 const res=await p.evaluate(async()=>{
   const g=window.__game, {renderer,scene,camera,water}=g;
   const THREE=await import('/vendor/three.module.js');
   const gl=renderer.getContext();
   const H=renderer.domElement.height;
   function px(x,yTop){ renderer.render(scene,camera); const a=new Uint8Array(4); gl.readPixels(x, H-yTop, 1,1, gl.RGBA, gl.UNSIGNED_BYTE, a); return Array.from(a); }
   const out={};
   out.default=[px(300,600),px(980,600),px(640,400)];
   const saved=water.mesh.material;
   water.mesh.material=new THREE.MeshBasicMaterial({color:0x00ff00});
   out.basicGreen=[px(300,600),px(980,600),px(640,400)];
   water.mesh.material=new THREE.ShaderMaterial({
     vertexShader:'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
     fragmentShader:'void main(){ gl_FragColor = vec4(0.05, 0.55, 0.5, 1.0); }'
   });
   out.freshShader=[px(300,600),px(980,600),px(640,400)];
   water.mesh.material=saved;
   out.savedCacheKey=renderer.properties.get(saved).currentProgram?.cacheKey;
   out.skyCacheKey=renderer.properties.get(scene.children.find(o=>o.material&&o.material.isShaderMaterial&&o.geometry.type==='SphereGeometry').material).currentProgram?.cacheKey;
   out.waterProgVersion=renderer.properties.get(saved).__version;
   return out;
 });
 console.log(JSON.stringify(res,null,2));
 await b.close();
})();
