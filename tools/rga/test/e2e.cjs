const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const jsQR = require('jsqr');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:4000/rga/?emu';
const OUT = require('os').tmpdir() + '/rga-shots';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name, extra); if (!cond) fails++; };

async function join(browser, name, start, end, office, role, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { console.log('PAGEERROR', name, e.message); fails++; });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console.error', name, m.text().slice(0, 200)); });
  await page.goto(BASE);
  await page.waitForSelector('#vJoin:not([hidden])');
  await page.fill('#fName', name);
  await page.selectOption('#fStart', String(start));
  if (end === 'now') await page.check('#fCurrent'); else await page.selectOption('#fEnd', String(end));
  await page.fill('#fOffice', office); await page.fill('#fRole', role);
  await page.click('#joinBtn');
  await page.waitForSelector('#vMe:not([hidden])');
  return { ctx, page };
}
async function qrOf(page) {
  const buf = await page.locator('#meQr').screenshot();
  const png = PNG.sync.read(buf);
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
}

(async () => {
  const browser = await chromium.launch();
  // validation control
  {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(BASE);
    await p.waitForSelector('#vJoin:not([hidden])');
    await p.fill('#fName', 'X'); await p.selectOption('#fStart', '2015'); await p.selectOption('#fEnd', '2010'); await p.click('#joinBtn');
    check('rejects end before start', /left before/.test(await p.textContent('#joinErr')));
    await ctx.close();
  }
  const A = await join(browser, 'Alice Arnold', 2005, 2012, 'New York', 'Technology');
  const B = await join(browser, 'Bob Brown', 2010, 2015, 'New York', 'Design');
  const C = await join(browser, 'Carol Chen', 2016, 'now', 'London', 'Technology');
  await A.page.screenshot({ path: OUT + '/1-me.png' });

  const urlA = await qrOf(A.page);
  check('QR decodes to a code URL', /\/rga\/#c=\w+\.\w+$/.test(urlA || ''), urlA);

  // Bob "scans" Alice: same page, hash-only navigation
  await B.page.goto(urlA.replace('/rga/#', '/rga/?emu#'));
  await B.page.waitForSelector('#sheet:not([hidden])', { timeout: 10000 });
  const bSheet = await B.page.textContent('#sheetBox');
  check('Bob sees 3 years with Alice', /Alice Arnold/.test(bSheet) && /3 years/.test(bSheet) && /2010 to 2012/.test(bSheet), bSheet.replace(/\s+/g, ' ').slice(0, 160));
  check('same office flagged', /New York\s*same as you/.test(bSheet));
  await B.page.waitForTimeout(600); await B.page.screenshot({ path: OUT + '/2-result.png' });

  await A.page.waitForSelector('#sheet:not([hidden])', { timeout: 10000 });
  const aSheet = await A.page.textContent('#sheetBox');
  check('Alice gets incoming Bob sheet', /Just connected with you/.test(aSheet) && /Bob Brown/.test(aSheet) && /3 years/.test(aSheet));
  await A.page.click('#rDone');
  await A.page.waitForFunction(() => document.querySelector('#sOver').textContent === '1');
  check('Alice overlaps = 1', true);

  // rescan: already connected
  await B.page.click('#rDone');
  await B.page.goto(urlA.replace('/rga/#', '/rga/?emu#'));
  await B.page.waitForSelector('#sheet:not([hidden])');
  check('rescan says already connected', /already connected/.test(await B.page.textContent('#sheetBox')));
  await B.page.click('#rDone');

  // Carol scans Alice: no overlap
  const C2 = C.page;
  await C2.goto(urlA.replace('/rga/#', '/rga/?emu#'));
  await C2.waitForSelector('#sheet:not([hidden])');
  const cSheet = await C2.textContent('#sheetBox');
  check('Carol: different eras', /Different eras/.test(cSheet) && /left in 2012; you started in 2016/.test(cSheet), cSheet.replace(/\s+/g, ' ').slice(0, 160));
  await C2.click('#rDone');

  // own code
  const urlC = await qrOf(C2);
  await C2.goto(urlC.replace('/rga/#', '/rga/?emu#'));
  await C2.waitForSelector('#toast:not([hidden])');
  check('own code refused', /your own code/.test(await C2.textContent('#toast')));

  // forged token
  await C2.goto(urlA.replace('/rga/#', '/rga/?emu#').replace(/\.(\w+)$/, '.forgedforgedforged1234'));
  await new Promise(r => setTimeout(r, 1500));
  // C already linked to A, so forged token to A shows "already". Use Bob with forged token instead:
  const urlB = await qrOf(B.page);
  await C2.goto(urlB.replace('/rga/#', '/rga/?emu#').replace(/\.(\w+)$/, '.forgedforgedforged1234'));
  await C2.waitForFunction(() => /didn’t work/.test(document.querySelector('#toast').textContent), null, { timeout: 8000 }).catch(() => {});
  check('forged token refused', /didn’t work/.test(await C2.textContent('#toast')), await C2.textContent('#toast'));

  // Alice's list and stats
  await A.page.waitForFunction(() => document.querySelectorAll('#myList li').length === 2);
  check('Alice has 2 people', true);
  check('Alice met 2', (await A.page.textContent('#sMet')) === '2');
  await A.page.waitForFunction(() => /#\d/.test(document.querySelector('#sRank').textContent));
  check('Alice rank #1 (tied)', (await A.page.textContent('#sRank')) === '#1', await A.page.textContent('#sRank'));
  await A.page.screenshot({ path: OUT + '/3-me-after.png', fullPage: true });

  // Alice was scanned by Carol meanwhile
  check('Alice saw Carol incoming', /Carol Chen/.test(await A.page.textContent('#sheetBox')) && !(await A.page.isHidden('#sheet')));
  await A.page.click('#rDone');
  // leaderboard tab
  await A.page.click('.tab[data-tab=board]');
  await A.page.waitForFunction(() => document.querySelectorAll('#boardList li').length >= 3);
  const names = await A.page.$$eval('#boardList li .nm b', (els) => els.map((e) => e.textContent));
  const ranks = await A.page.$$eval('#boardList li .rank', (els) => els.map((e) => e.textContent));
  check('leaderboard: Alice and Bob tied at 1, Carol 3rd', /^Carol/.test(names[2]) && ranks.join() === '1,1,3', JSON.stringify(names) + ranks.join());
  await A.page.screenshot({ path: OUT + '/4-board.png' });

  // projector
  const P = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await P.newPage();
  await pp.goto('http://localhost:4000/rga/?emu#board');
  await pp.waitForFunction(() => document.querySelectorAll('#boardList li').length >= 3 && document.querySelector('#bLinks').textContent !== '0');
  check('board stats', (await pp.textContent('#bPlayers')) === '3' && (await pp.textContent('#bLinks')) === '2' && (await pp.textContent('#bOld')) === '2005',
    [await pp.textContent('#bPlayers'), await pp.textContent('#bLinks'), await pp.textContent('#bOld')].join(','));
  await pp.screenshot({ path: OUT + '/5-projector.png' });

  // camera scan with a fake video of Bob's QR, for a fresh player Dan
  const qrPng = OUT + '/qrB.png';
  fs.writeFileSync(qrPng, await B.page.locator('#meQr').screenshot());
  execSync(`ffmpeg -y -loglevel error -loop 1 -i ${qrPng} -vf "scale=400:-1,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p" -t 3 -r 10 ${OUT}/qrB.y4m`);
  const camBrowser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${OUT}/qrB.y4m`] });
  const D = await join(camBrowser, 'Dan Diaz', 2011, 2011, 'Austin', 'Strategy', { permissions: ['camera'] });
  await D.page.click('#scanBtn');
  await D.page.waitForSelector('#sheet:not([hidden])', { timeout: 15000 });
  const dSheet = await D.page.textContent('#sheetBox');
  check('camera scan connects Dan to Bob (1 year)', /Bob Brown/.test(dSheet) && /1 year/.test(dSheet) && /in 2011/.test(dSheet), dSheet.replace(/\s+/g, ' ').slice(0, 120));
  check('scanner closed after scan', await D.page.isHidden('#scanner'));
  await camBrowser.close();

  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
