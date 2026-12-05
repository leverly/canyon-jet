const puppeteer=require('puppeteer-core');
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await wait(600);
 // 1. sky shader flat, depthTest true
 await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   const g=window.__game; const sky=g.scene.children.find(o=>o.geometry&&o.geometry.type==='SphereGeometry');
   window.__sky=sky; window.__skymat=sky.material;
   sky.material=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
     vertexShader:'varying vec3 vD; void main(){vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
     fragmentShader:'varying vec3 vD; void main(){ gl_FragColor=vec4(0.2,0.55,0.9,1.0); }'});
 });
 await wait(1200);
 await p.screenshot({path:'review/iso-sky-flat.png'});
 // 2. water flat gradient by uv.x
 await p.evaluate(async()=>{
   const THREE=await import('/vendor/three.module.js');
   const g=window.__game; window.__watermat=g.water.mesh.material;
   g.water.mesh.material=new THREE.ShaderMaterial({side:THREE.DoubleSide,
     vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
     fragmentShader:'varying vec2 vUv; void main(){ gl_FragColor=vec4(0.05+0.1*vUv.x, 0.35+0.2*vUv.x, 0.45, 1.0); }'});
 });
 await wait(1200);
 await p.screenshot({path:'review/iso-water-flat.png'});
 await b.close();
})();
