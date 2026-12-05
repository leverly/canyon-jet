const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio']});
 const p=await b.newPage(); await p.setViewport({width:1280,height:720});
 const logs=[]; p.on('console',m=>logs.push(m.type()+': '+m.text().slice(0,300))); p.on('pageerror',e=>logs.push('PAGEERR '+e.message));
 await p.goto('http://127.0.0.1:8123/index.html',{waitUntil:'networkidle0'});
 await p.waitForFunction('window.__boot&&window.__boot.ready===true',{timeout:30000});
 await p.evaluate(()=>{window.__game.game.hud.hide();window.__game.game.hud.hideTitle();window.__game.game.begin();});
 await p.waitForFunction('window.__game.snapshot().mode==="running"',{timeout:15000});
 await new Promise(r=>setTimeout(r,400));
 const programs=await p.evaluate(()=>window.__game.renderer.info.programs.map(pr=>({name:pr.name,diag:pr.diagnostics||null})));
 console.log('PROGRAMS',JSON.stringify(programs.filter(x=>x.diag),null,2));

 async function setFrag(body,label){
   await p.evaluate((b)=>{
     const m=window.__game.water.mesh.material;
     m.fragmentShader=`varying vec2 vUv; varying vec3 vWorld; varying float vFogDepth;\n${b}`;
     m.needsUpdate=true;
   },body);
   await new Promise(r=>setTimeout(r,400));
   await p.screenshot({path:`review/${label}.png`});
 }
 await setFrag(`void main(){ gl_FragColor=vec4(0.12,0.45,0.42,1.0); }`,'s1-flat');
 await setFrag(`uniform float uTime; uniform vec3 uDeep;\nvoid main(){ gl_FragColor=vec4(uDeep,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,'s2-uniform-tonemap');
 await setFrag(`uniform float uTime; uniform vec3 uDeep; uniform vec3 uFogColor; uniform float uFogNear,uFogFar;\nvoid main(){ vec3 col=uDeep; float fog=smoothstep(uFogNear,uFogFar,vFogDepth); col=mix(col,uFogColor,fog); gl_FragColor=vec4(col,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,'s3-fog');
 console.log('LOGS',logs.filter(l=>/shader|error|THREE/i.test(l)).slice(0,10));
 await b.close();
})();
