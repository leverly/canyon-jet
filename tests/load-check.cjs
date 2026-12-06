// Load every page and report any JS error / missing module.
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage();
  const logs = [];
  p.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') logs.push('console: ' + m.text().slice(0, 300)); });
  for (const id of ['redstone', 'granite', 'ember', 'serpent']) {
    await p.goto(`http://127.0.0.1:8123/index.html?q=low&track=${id}`, { waitUntil: 'networkidle0', timeout: 90000 });
    try {
      await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 40000 });
      const info = await p.evaluate(() => ({
        track: window.__game.track.id,
        boats: window.__game.rivals ? window.__game.rivals.racers.length : 0,
        ramps: window.__game.track.ramps().length,
        draws: window.__game.game.snapshot().drawCalls,
      }));
      console.log(id, 'OK', JSON.stringify(info));
    } catch (e) {
      console.log(id, 'FAIL', JSON.stringify(logs.slice(0, 4)));
    }
  }
  await b.close();
})();
