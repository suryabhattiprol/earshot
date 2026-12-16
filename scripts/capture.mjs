// Records the demo video: scripted clicks in headless Chrome, captions, and a narration track made with macOS `say`.
import { execFileSync } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = `${root}dist-video/`;
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const click = (selector) => (page) => page.click(selector);
const sample = (name) => async (page) => {
  await page.click(`[data-sample="${name}"]`);
  await page.waitForFunction((n) => document.getElementById('status').textContent.includes(n), {}, name);
};
const all = (...steps) => async (page) => { for (const s of steps) await s(page); };
const speed = (value) => (page) => page.$eval('#wpm', (node, v) => { node.value = v; node.dispatchEvent(new Event('input')); }, value);
const toTop = (page) => page.$eval('#results', (node) => node.scrollTo({ top: 0, behavior: 'smooth' }));
// Scroll only the results panel, so the header and the page stay on screen.
const showInResults = (selector, index = 0) => (page) => page.evaluate((s, i) => {
  const panel = document.getElementById('results');
  const node = document.querySelectorAll(s)[i];
  if (node.tagName === 'DETAILS') node.open = true;
  panel.scrollTo({ top: node.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop - 12, behavior: 'smooth' });
}, selector, index);

const scenes = [
  ['A sighted student looks at this worksheet and sees question one straight away. A blind student has to listen their way there.', all(sample('tagged-worksheet'), click('#mute'))],
  ['Hide everything the screen reader has not reached yet, and press play. This is all they have so far, one block at a time, in the order the file decides.', all(speed('330'), click('#blind'), click('#play'))],
  ['The glowing line is the path through the page. Each tag in the P D F points at a piece of the page, and Earshot joins the two.', async () => {}],
  ['Then it counts the cost. Four key presses to the first question if you know to jump by headings, and much longer if you listen straight through.', all(click('#play'), click('#blind'), speed('180'))],
  ['Every question gets its own price. Listen your way to the third one.', all(showInResults('#questions li', 2), (page) => page.evaluate(() => document.querySelectorAll('#questions button')[2].click()))],
  ['This is the same sheet, saved without tags. There are no headings to jump to, and the reading order is a guess. The cost goes up.', all(click('#play'), toTop, sample('untagged-worksheet'))],
  ['And this sheet is mostly pictures. Four of the five have no description, so a screen reader can only say: image.', sample('image-heavy')],
  ['The app tells a teacher what to fix: turn tags on, use real headings, and describe the pictures.', showInResults('#verdict h2')],
  ['We ran the same code on seventy P D Fs from public education agencies. Thirty six percent had no tags. Two thirds had no headings. On exams and worksheets, the median was twenty key presses to reach the first detected question.', all(toTop, sample('tagged-worksheet'))],
  ['Listening straight through, that median is over two minutes, before the first question even starts.', async () => {}],
  ['P A C and Acrobat can already show reading order. What Earshot adds is the moving path, the voice, and the price of every question.', all(speed('300'), click('#play'))],
  ['It has limits. Finding questions uses a simple rule that can miss some. Order in untagged files is a guess. And no blind user has tested it yet.', all(click('#play'), showInResults('details', 1))],
  ['Everything runs in your browser. Nothing is uploaded, there is no account, and no AI model reads your file.', toTop],
  ['Earshot. Before you post a worksheet, hear how far away question one really is.', async () => {}],
];

const clips = scenes.map(([line], i) => {
  const file = `${out}line${i}.aiff`;
  execFileSync('say', ['-r', '172', '-o', file, line]);
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
  return { file, seconds };
});

const server = await preview({ root, preview: { port: 4719, strictPort: true } });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1.5 },
});
const starts = [];
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4719/', { waitUntil: 'networkidle0' });
  await page.addStyleTag({ content: 'body{height:calc(100vh - 84px)!important}#caption{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);width:max-content;max-width:96%;background:#000e;color:#fff;font:600 18px/1.35 system-ui;padding:10px 18px;border-radius:10px;text-align:center;z-index:9}' });
  await page.evaluate(() => { const c = document.createElement('p'); c.id = 'caption'; document.body.append(c); });
  const recorder = await page.screencast({ path: `${out}screen.webm`, ffmpegPath: '/opt/homebrew/bin/ffmpeg' });
  const began = Date.now();
  for (const [i, [line, act]] of scenes.entries()) {
    await act(page);
    starts.push(Date.now() - began);
    await page.$eval('#caption', (node, text) => { node.textContent = text; }, line.replaceAll('P D F', 'PDF').replace('P A C', 'PAC'));
    await new Promise((r) => setTimeout(r, clips[i].seconds * 1000 + 1500));
  }
  await recorder.stop();
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

const inputs = clips.flatMap((c) => ['-i', c.file]);
const delays = clips.map((_, i) => `[${i + 1}:a]adelay=${starts[i]}:all=1[a${i}]`).join(';');
const mix = `${delays};${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length}:normalize=0[a]`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${out}screen.webm`, ...inputs, '-filter_complex', mix, '-map', '0:v', '-map', '[a]',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', `${out}demo.mp4`]);
for (const c of clips) await rm(c.file);
await rm(`${out}screen.webm`);
console.log('wrote dist-video/demo.mp4');
