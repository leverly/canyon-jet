// Equal-size art probes using the real chase camera, not the reference viewer.
// Replay a tangent-following path at 22 m/s for identical positions and speed.
const puppeteer = require('puppeteer-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const out = `out/cmp/look-${process.argv[2] || 'current'}`;
fs.mkdirSync(out, {recursive:true});
(async () => {
  const browser = await puppeteer.launch({headless:true,
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--hide-scrollbars']});
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.setViewport({width:1150,height:648});
    await p.evaluateOnNewDocument(() => {
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = f => f.name === 'frame' && window.fixed ? 0 : raf(f);
      let seed=49;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    });
    await p.goto(`${process.env.BASE || 'http://127.0.0.1:8123/'}?track=${process.env.TRACK || 'redstone'}&q=${process.env.Q || 'high'}`,{waitUntil:'networkidle0'});
    await p.waitForFunction(()=>window.__boot?.ready);
    await p.evaluate(()=>{window.fixed=true;});
    for (const [id,t] of Object.entries({bend:0.085, gorge:0.36, falls:0.62, return:0.87})) {
      const bbox = await p.evaluate(async t=>{
        const {Vector3} = await import('three');
        const {game,boat,camera,track,water,composer,plants,sky,rivals,envProps} = window.__game;
        game.begin(); game.mode='running'; game.countdownT=0; game.cameraInited=false;
        game.hud.show(); game.hud.setCountdown(null); game.hud.el.toast.classList.remove('show');
        game.hud.el.minimap.classList.add('hidden'); game.hud.setTime(84); game.hud.setSpeed(32); game.hud.el.score.textContent='24,850';
        game.gates.forEach(g=>g.group.visible=false); rivals.setVisible(false); game.gameplay.root.visible=false;
        game.wake.reset(); boat.reset(t,0); game.shake=0;
        for(let i=0;i<=120;i++) {
          const at=track.wrapT(t-(120-i)*22/60/track.totalArc);
          const f=track.frameAt(at);
          boat.prevPos.copy(boat.pos); boat.pos.copy(f.p); boat.heading=Math.atan2(f.tan.x,f.tan.z);
          boat.vel.copy(f.tan).multiplyScalar(22); boat.normSpeed=22/boat.TOP; boat.trackHint=Math.round(at*track.samples)%track.samples;
          boat.root.position.copy(boat.pos); boat.root.rotation.y=boat.heading;
          boat.pitchSmooth=Math.atan(f.slope); boat.pivot.rotation.x=-0.02-boat.normSpeed*.075-boat.pitchSmooth*.9;
          boat.time=game.time=3+i/60; boat.raceKit.update(1/60,boat);
          game.wake.push(boat.stern(),boat.right(),boat.normSpeed,1/60); game.wake.update(1/60);
          game.updateSun(); game.updateCamera(1/60);
        }
        water.update(5,boat.pos,boat.normSpeed,boat.forward()); envProps.update(5);
        sky.material.uniforms.uTime.value=5;
        for(const mesh of plants)mesh.material.userData.uTime.value=5;
        for(const pass of composer.passes)if(pass.uniforms?.uTime)pass.uniforms.uTime.value=5;
        composer.render();
        const pts=[];
        for(const [z,w] of [[-3.08,.81],[-2.65,.96],[-.35,1.16],[1.35,1.05],[2.5,.62],[3.05,.05]]) {
          for(const x of [w,-w]) for(const y of [0,.84]) pts.push(boat.pivot.localToWorld(new Vector3(x,y,z)).project(camera));
        }
        const xs=pts.map(v=>v.x*.5+.5),ys=pts.map(v=>.5-v.y*.5);
        return {cx:(Math.min(...xs)+Math.max(...xs))/2,w:Math.max(...xs)-Math.min(...xs),bottom:Math.max(...ys),top:Math.min(...ys)};
      },t);
      console.log(id, Object.values(bbox).map(x=>x.toFixed(3)));
      fs.writeFileSync(`${out}/${id}.json`,JSON.stringify(bbox));
      await p.screenshot({path:`${out}/${id}.png`});
      await p.evaluate(()=>window.__game.game.hud.hide());
      await p.screenshot({path:`${out}/${id}-clean.png`});
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
