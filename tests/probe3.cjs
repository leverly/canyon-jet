const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:'review/t0-original.png'});
 await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   window.__saved=window.__game.water.mesh.material;
   window.__game.water.mesh.material=new THREE.ShaderMaterial({
     vertexShader:'varying vec3 vW; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }',
     fragmentShader:'varying vec3 vW; void main(){ gl_FragColor=vec4(0.05,0.55,0.5,1.0); }'
   });
 });
 await new Promise(r=>setTimeout(r,500));
 await p.screenshot({path:'review/t1-fresh-teal.png'});
 await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   window.__game.water.mesh.material=new THREE.ShaderMaterial({
     vertexShader:'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
     fragmentShader:'varying vec2 vUv; void main(){ gl_FragColor=vec4(vUv.x, vUv.y*0.2, 0.9, 1.0); }'
   });
 });
 await new Promise(r=>setTimeout(r,500));
 await p.screenshot({path:'review/t2-uv.png'});
 await p.evaluate(()=>{ window.__game.water.mesh.material=window.__saved; });
 await new Promise(r=>setTimeout(r,500));
 await p.evaluate(()=>{ const u=window.__game.water.mesh.material.uniforms; u.uDeep.value.setRGB(1,0,0); u.uMid.value.setRGB(1,0,0); u.uShallow.value.setRGB(1,0,0); u.uFoam.value.setRGB(0,0,1); });
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:'review/t3-uniforms.png'});
 await b.close();
})();
