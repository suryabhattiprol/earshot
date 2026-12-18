// Records the silent demo video from the real live site: node scripts/capture.mjs <exam.pdf> [url]
// Writes dist-video/earshot-demo.mp4 and docs/video-script.md.
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const exam = process.argv[2];
const URL_ = process.argv[3] ?? 'https://earshot-ruddy.vercel.app/';
const OUT = 'dist-video/earshot-demo.mp4';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const font = (await readFile('node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2')).toString('base64');

const stage = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:200 800}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1280px;height:720px;overflow:hidden;font-family:A,sans-serif;background:#16213d;color:#16213d}
iframe{display:block;width:1280px;height:648px;border:0;background:#eef1f8}
#cap{height:72px;display:flex;align-items:center;justify-content:center;padding:0 2rem;color:#fff;font-size:25px;font-weight:600}
#cap span{transition:opacity .3s,transform .3s}
#cap span.out{opacity:0;transform:translateY(8px)}
#card{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:22px;background:#eef1f8;opacity:0;pointer-events:none;transition:opacity .6s;padding:60px;z-index:5}
#card.show{opacity:1}
.rise{opacity:0;animation:rise .8s cubic-bezier(.2,.7,.2,1) forwards;animation-delay:var(--d,0s)}
@keyframes rise{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
h1{font-size:92px;font-weight:800;letter-spacing:-.01em}
h2{font-size:52px;font-weight:800;line-height:1.2;max-width:1000px}
p{font-size:30px;line-height:1.45;color:#49557a;max-width:960px}
.wave{display:flex;gap:10px;align-items:center;height:110px}
.wave i{width:14px;border-radius:7px;background:#3538cd;height:30px;animation:w 1.1s ease-in-out infinite alternate;animation-delay:var(--d)}
@keyframes w{to{height:110px}}
.stats{display:flex;gap:70px;margin-top:10px}
.stat b{display:block;font-size:86px;color:#3538cd;line-height:1}
.stat span{display:block;width:280px;margin-top:8px;font-size:23px;color:#49557a}
.grid{display:grid;grid-template-columns:repeat(14,1fr);gap:4px;width:280px;margin:14px auto 0}
.grid i{height:22px;border-radius:2px;border:1px solid #9aa4c4;background:#fff}
.grid i.on{animation:fill .25s forwards;animation-delay:var(--d)}
@keyframes fill{to{background:#3538cd;border-color:#3538cd}}
mark{background:#ffe066;color:inherit;padding:0 .2em}
#cursor{position:fixed;left:0;top:0;width:28px;height:28px;z-index:9;transform:translate(1000px,500px);opacity:0;transition:opacity .3s}
#ripple{position:fixed;width:46px;height:46px;margin:-23px;border-radius:50%;border:4px solid #3538cd;opacity:0;z-index:8}
#ripple.go{animation:rip .5s ease-out}
@keyframes rip{from{opacity:1;transform:scale(.3)}to{opacity:0;transform:scale(1.3)}}
#chip{position:fixed;left:0;top:0;z-index:8;display:none;padding:10px 16px;background:#fff;border:2px solid #3538cd;border-radius:10px;font-size:19px;font-weight:700;box-shadow:0 14px 30px -10px rgb(22 33 61/.45)}
#cursor,#ripple,#chip{pointer-events:none}
</style>
<iframe id="app" src="/"></iframe><div id="cap"><span></span></div><div id="card"></div><div id="ripple"></div><div id="chip">cell-transport-worksheet.pdf</div>
<svg id="cursor" viewBox="0 0 24 24"><path d="M3 2l7.5 19 2.6-7.4L20.5 11z" fill="#16213d" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  defaultViewport: null,
  args: ['--window-size=1280,807', '--force-device-scale-factor=1.5', '--hide-scrollbars', '--mute-audio'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.setRequestInterception(true);
page.on('request', (r) => (r.url() === URL_ + '__stage' ? r.respond({ contentType: 'text/html', body: stage }) : r.continue()));
await page.goto(URL_ + '__stage', { waitUntil: 'networkidle0' });
const app = await (await page.$('#app')).contentFrame();
await app.waitForSelector('#demo-toggle:not([hidden])', { timeout: 60000 });

const log = [];
let started;
const say = async (text) => {
  log.push([Math.round((Date.now() - started) / 1000), text]);
  await page.evaluate(async (t) => {
    const s = document.querySelector('#cap span');
    s.classList.add('out');
    await new Promise((r) => setTimeout(r, 300));
    s.textContent = t;
    s.classList.remove('out');
  }, text);
};
const show = (html) => page.evaluate((h) => { const c = document.getElementById('card'); c.innerHTML = h; c.classList.add('show'); document.getElementById('cursor').style.opacity = 0; }, html);
const hide = async () => { await page.evaluate(() => { document.getElementById('card').classList.remove('show'); document.getElementById('cursor').style.opacity = 1; }); await sleep(700); };

let at = { x: 1000, y: 500 };
const glide = async (x, y, ms = 800, chip = false) => {
  const from = at;
  const n = Math.round(ms / 16);
  const t0 = Date.now();
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
    at = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
    await page.evaluate((p, c) => {
      document.getElementById('cursor').style.transform = `translate(${p.x - 4}px,${p.y - 3}px)`;
      if (c) document.getElementById('chip').style.transform = `translate(${p.x + 14}px,${p.y + 18}px)`;
    }, at, chip);
    const wait = t0 + i * 16 - Date.now();
    if (wait > 0) await sleep(wait);
  }
  await page.mouse.move(x, y);
};
const centre = async (sel, fx = 0.5, fy = 0.5) => {
  const el = await app.waitForSelector(sel, { visible: true });
  const b = await el.boundingBox();
  return [b.x + b.width * fx, b.y + b.height * fy];
};
const point = async (sel, ms, fx, fy) => glide(...(await centre(sel, fx, fy)), ms);
const tap = async (sel, fx, fy) => {
  await point(sel, 700, fx, fy);
  await page.evaluate((p) => { const r = document.getElementById('ripple'); r.style.left = p.x + 'px'; r.style.top = p.y + 'px'; r.classList.remove('go'); r.offsetWidth; r.classList.add('go'); }, at);
  await page.mouse.click(at.x, at.y);
  await sleep(250);
};
// Eased scroll of the page, or of whatever box scrolls around `sel`.
const scroll = (sel, by, ms = 1400) => app.evaluate(async (sel, by, ms) => {
  let box = document.scrollingElement;
  if (sel) for (let n = document.querySelector(sel); n; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) { box = n; break; }
  const from = box.scrollTop;
  const delta = typeof by === 'string' ? document.querySelector(by).getBoundingClientRect().top - 8 : by;
  const t0 = performance.now();
  await new Promise((done) => {
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      box.scrollTo({ top: from + delta * (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2), behavior: 'instant' });
      k < 1 ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  });
}, sel, by, ms);
const report = () => app.waitForFunction(() => !document.getElementById('report').hidden && !document.getElementById('report').classList.contains('loading') && document.getElementById('verdict').textContent, { timeout: 40000 });
const home = async () => { await tap('#home'); await app.waitForSelector('.dropzone', { visible: true }); await sleep(600); };

const expect = async (name, test) => app.waitForFunction(test, { timeout: 5000 }).catch(() => { throw new Error('did not happen: ' + name); });

// ---- recording ----
await mkdir('dist-video', { recursive: true });
await show(`<div class="wave rise">${[0, .3, .6, .15, .45, .75, .2].map((d) => `<i style="--d:-${d * 2}s"></i>`).join('')}</div><h1 class="rise" style="--d:.2s">Earshot</h1><p class="rise" style="--d:.6s">Hear your worksheet the way a blind student does</p>`);
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-use_wallclock_as_timestamps', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', '-vf', 'fps=30,scale=in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
const cdp = await page.createCDPSession();
let last;
cdp.on('Page.screencastFrame', async (f) => {
  last = Buffer.from(f.data, 'base64');
  ff.stdin.write(last);
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
started = Date.now();
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: 1920, maxHeight: 1080 });
await sleep(5500);
await show(`<h2 class="rise">You see a whole page at once.</h2><h2 class="rise" style="--d:1.8s">A screen reader reads it from the top, <mark>one piece at a time.</mark></h2><p class="rise" style="--d:4s">So how long does it take to reach question 1?</p>`);
await sleep(8000);

await say('Earshot checks a worksheet PDF before you hand it out.');
await hide();
await sleep(2200);
await say('Drop in a file. It is read in your browser and never uploaded.');
await point('.dropzone', 1100);
await sleep(3000);

await say('One worksheet, read two ways.');
await scroll(null, '.example', 1600);
await sleep(1500);
await say('Your eyes jump to question 1. A screen reader gets there piece by piece.');
await app.waitForSelector('#demo-line.found', { timeout: 40000 });
await sleep(3000);

await scroll(null, -5000, 1100);
await say('Drag your own worksheet onto the page.');
await glide(1140, 600, 600);
await page.evaluate(() => (document.getElementById('chip').style.display = 'block'));
await glide(...(await centre('.dropzone', 0.5, 0.6)), 1500, true);
const drag = (type) => app.evaluate(async (type) => {
  window.__dt ??= await (async () => { const dt = new DataTransfer(); dt.items.add(new File([await (await fetch('/samples/tagged-worksheet.pdf')).blob()], 'cell-transport-worksheet.pdf', { type: 'application/pdf' })); return dt; })();
  document.querySelector('.dropzone').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
}, type);
await drag('dragover');
await sleep(900);
await page.evaluate(() => (document.getElementById('chip').style.display = 'none'));
await drag('drop');
await report();
await say('The answer comes first: how far away question 1 is.');
await point('#verdict', 900, 0.3);
await sleep(3500);
await point('#facts', 900, 0.3);
await sleep(2500);

await app.select('#wpm', '260');
await tap('#blind');
await say('Press play to follow the reading order. Cover unread hides what has not been said.');
await tap('#play');
await expect('playing', () => document.getElementById('play-label').textContent === 'Pause');
await sleep(13000);
await say('The tape is the whole listen. Click anywhere on it to jump.');
await tap('#tape', 0.62);
await sleep(3500);
await tap('#play');
await tap('#blind');

await say('Every question is listed with its distance. Click one to go to it.');
await sleep(1200);
await tap('#questions li:nth-child(4) button');
await sleep(3500);

await say('Fix it: what to change, with the steps to do it in Word.');
await tap('#tab-fix');
await expect('fix tab', () => !document.getElementById('panel-fix').hidden);
await sleep(2500);
await scroll('#fixes', 260, 1800);
await sleep(2200);
await scroll('#fixes', -900, 700);
const picture = await app.$$('#fixes button');
if (!picture.length) throw new Error('no picture button');
{
  await say('A picture with no description is pointed out on the page.');
  await picture[0].evaluate((n) => n.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await sleep(900);
  const b = await picture[0].boundingBox();
  await glide(b.x + b.width / 2, b.y + b.height / 2, 700);
  await page.mouse.click(at.x, at.y);
  await sleep(3500);
}

await say('Reading order: the words a screen reader gets, in the order it gets them.');
await tap('#tab-order');
await expect('order tab', () => !document.getElementById('panel-order').hidden);
await sleep(2000);
await scroll('#transcript', 380, 2600);
await sleep(1200);

await say('Now the same sheet, saved without tags. It looks identical.');
await home();
await tap('[data-sample="untagged-worksheet"]');
await report();
await sleep(3000);
await say('But without tags the reading order is a guess, and there are no headings to jump by.');
await point('#facts', 900, 0.3);
await sleep(2500);
await tap('#play');
await sleep(6500);
await tap('#play');

await say('A real one: a New York State Regents science exam. The first 12 pages are read.');
await home();
await point('.dropzone .button', 800);
await sleep(600);
await (await app.$('#file')).uploadFile(exam);
await report();
await point('#verdict', 800, 0.3);
await sleep(4000);
await say('Every block and every question, marked on the tape.');
await tap('#tape', 0.3);
await sleep(2500);
await tap('#tape', 0.75);
await sleep(3000);

const stat = (n, text, d) => `<div class="stat rise" style="--d:${d}s"><b>${n} of 70</b><span>${text}</span><div class="grid">${Array.from({ length: 70 }, (_, i) => `<i${i < n ? ` class="on" style="--d:${(d + 0.6 + i * 0.03).toFixed(2)}s"` : ''}></i>`).join('')}</div></div>`;
await show(`<h2 class="rise">We ran it on 70 public school PDFs</h2><div class="stats">${stat(47, 'had no headings, so there was nothing to jump to', 0.6)}${stat(31, 'had a picture with no description', 1.6)}${stat(25, 'had no tags, so the reading order is left to chance', 2.6)}</div><p class="rise" style="--d:5s">Four public education agencies. Half are New York Regents exams, so this is not a random sample.</p>`);
await sleep(13000);
await show(`<h2 class="rise">What it does not do</h2><p class="rise" style="--d:.8s">It is not a compliance checker.<br>Listening time is a worst case, and question finding is a simple rule that misses some.</p><p class="rise" style="--d:2.4s">No screen reader user has tested it yet. That is the next step.</p>`);
await sleep(9000);
await show(`<div class="wave rise">${[0, .3, .6, .15, .45].map((d) => `<i style="--d:-${d * 2}s"></i>`).join('')}</div><h2 class="rise" style="--d:.3s">earshot-ruddy.vercel.app</h2><p class="rise" style="--d:.9s">github.com/suryabhattiprol/earshot</p><p class="rise" style="--d:1.5s">Built for Ryze Hacks 2026, with AI help from Claude Code.</p>`);
await sleep(7000);

await cdp.send('Page.stopScreencast');
await sleep(300);
ff.stdin.end(last);
await new Promise((r) => ff.on('close', r));
await browser.close();

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
await writeFile('docs/video-script.md', `# Demo video\n\nSilent, captioned screen recording of the live site, made with \`node scripts/capture.mjs <exam.pdf>\`. Title cards open and close it.\n\n| Time | Caption |\n|---|---|\n${log.map(([s, t]) => `| ${clock(s)} | ${t} |`).join('\n')}\n`);
console.log('seconds', Math.round((Date.now() - started) / 1000), 'errors', JSON.stringify(errors));
