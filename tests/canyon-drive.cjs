// Record the live game, using Chrome keyboard events and no camera overrides.
const puppeteer = require('puppeteer-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const out = process.env.OUT || 'out/cmp';
const pause = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(out, {recursive:true});
  const browser = await puppeteer.launch({headless:true,
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--hide-scrollbars']});
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.setViewport({width:1150,height:648});
    const query = new URLSearchParams({track: process.env.TRACK || 'redstone', q: process.env.Q || 'high'});
    await p.goto(`${process.env.BASE || 'http://127.0.0.1:8123/'}?${query}`,{waitUntil:'networkidle0'});
    await p.waitForFunction(()=>window.__boot?.ready);
    await p.keyboard.press('Enter');
    await p.keyboard.down('KeyW');
    await p.waitForFunction(()=>window.__game.snapshot().mode==='running');
    const recording = await p.screencast({path:`${out}/rapids.webm`});
    const pressed = new Set();
    const steps = [];
    let next = 0;
    const captures = [0.065, 0.108, 0.146, 0.183, 0.223, 0.28, 0.323];
    const start = Date.now();
    while (Date.now()-start < 20000 && next < captures.length) {
      const frame = await p.evaluate(()=>{
        const g=window.__game;
        const s=g.snapshot();
        const aim=g.aimPoint(.019);
        const diff=Math.atan2(aim.x-s.pos.x,aim.z-s.pos.z)-s.heading;
        const angle=Math.atan2(Math.sin(diff),Math.cos(diff));
        return { t:s.t, angle, speed:s.speedKmh, nitro:s.nitro, gates:s.gatesCleared, jumps:s.jumps };
      });
      for (const [code, on] of [['KeyA',frame.angle>.025],['KeyD',frame.angle<-.025],['ShiftLeft',Math.abs(frame.angle)<.1 && frame.nitro>.35]]) {
        if (on===pressed.has(code)) continue;
        if (on) { await p.keyboard.down(code); pressed.add(code); }
        else { await p.keyboard.up(code); pressed.delete(code); }
      }
      steps.push({ms:Date.now()-start, keys:[...pressed], ...frame});
      if (frame.t>=captures[next]) {
        await p.screenshot({path:`${out}/race-live-${next}.png`});
        console.log(next,frame);
        next++;
      }
      await pause(42);
    }
    await recording.stop();
    await p.keyboard.up('KeyW');
    fs.writeFileSync(`${out}/rapids-input.json`, JSON.stringify(steps));
    assert.ok(next >= 3);
    await p.click('#minimap-panel summary');
    assert.equal(await p.evaluate(()=>document.querySelector('#minimap-panel').open),true);
    await p.click('.hint summary');
    assert.equal(await p.evaluate(()=>document.querySelector('.hint').open),true);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
