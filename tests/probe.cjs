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
   const g=window.__game; const THREE=await import('/vendor/three.module.js');
   const {renderer,scene,camera,water}=g;
   const gl=renderer.getContext();
   const out={};
   function px(x,y){ renderer.render(scene,camera); const a=new Uint8Array(4); gl.readPixels(x, renderer.domElement.height-y, 1,1, gl.RGBA, gl.UNSIGNED_BYTE, a); return Array.from(a); }
   out.pxWaterDefault=px(640,520);
   out.pxWallLeft=px(150,300);
   out.pxSky=px(700,40);
   out.pxFarWater=px(700,280);
   water.mesh.visible=false;
   out.pxWaterHidden=px(640,520);
   water.mesh.visible=true;
   const old=water.mesh.material;
   water.mesh.material=new THREE.ShaderMaterial({vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'void main(){gl_FragColor=vec4(0.1,0.5,0.45,1.0);}'});
   out.pxFreshFlat=px(640,520);
   water.mesh.material=old;
   out.versionBefore=old.version;
   old.fragmentShader='void main(){gl_FragColor=vec4(1.0,0.0,1.0,1.0);}';
   old.needsUpdate=true;
   out.versionAfter=old.version;
   out.pxEdited=px(640,520);
   const prog=renderer.properties.get(old);
   out.materialProps=Object.keys(prog||{});
   return out;
 });
 console.log(JSON.stringify(res,null,2));
 await b.close();
})();
