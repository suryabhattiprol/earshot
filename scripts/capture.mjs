// Records the demo video: scripted clicks in headless Chrome, captions, and a narration track made with macOS `say`.
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = `${root}dist-video/`;
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const click = (selector) => (page) => page.click(selector);
const all = (...steps) => async (page) => { for (const s of steps) await s(page); };
const ready = (page) => page.waitForFunction(() => !document.getElementById('report').hidden && !document.getElementById('report').classList.contains('loading'));
const home = (page) => page.evaluate(() => { if (!document.getElementById('report').hidden) document.getElementById('again').click(); });
const sample = (name) => all(home, click(`[data-sample="${name}"]`), ready);
const speed = (value) => (page) => page.select('#wpm', value);
const scrollToSection = (selector) => (page) => page.$eval(selector, (node) => node.scrollIntoView({ behavior: 'smooth' }));
const question = (n) => (page) => page.evaluate((i) => document.querySelectorAll('#questions button')[i].click(), n);

// [narration, what is on screen, what to do]
const scenes = [
  ['A sighted student looks at a worksheet and finds question one at once. A screen reader takes the long way there.', 'Start screen with the live demo', async () => {}],
  ['Choose a PDF, or try a sample. Earshot answers first: question one is four key presses away, and forty eight seconds of listening.', 'Report for the tagged worksheet', all(sample('tagged-worksheet'), click('#mute'))],
  ['This strip is the listening tape. Everything that gets read, in order, sized by how long it takes to say. The yellow blocks are questions.', 'The listening tape', async () => {}],
  ['Cover what has not been read, and press play. This is all the student has heard so far, one block at a time, in the order the file decides.', 'Unread blocks covered, playback running', all(speed('260'), click('#blind'), click('#play'))],
  ['Pick any question to hear the whole walk to it. This is the third one.', 'Question 3 chosen from the list', all(click('#blind'), speed('360'), question(2))],
  ['This is the same sheet, saved without tags. There are no headings to jump to, and the order is a guess. Question one is now nine presses away.', 'Untagged sheet', all(speed('180'), sample('untagged-worksheet'))],
  ['Here, four pictures have no description. A screen reader can only say: image.', 'Picture-heavy sheet', sample('image-heavy')],
  ['Fix it lists what to change, in plain steps a teacher can follow, and shows each picture that needs words.', 'Fix it tab, then one of the pictures', all(click('#tab-fix'), click('.show-list button'))],
  ['We ran the same code on seventy P D Fs from public education agencies. Forty seven had no headings. Twenty five had no tags at all.', 'Findings from 70 public PDFs', all(home, scrollToSection('.findings'))],
  ['On exams and worksheets, the middle file needed twenty key presses to reach its first detected question.', 'Findings note', async () => {}],
  ['P A C and Acrobat can already show reading order. What Earshot adds is the voice, the tape, and a price for every question.', 'Back to a report, playing', all(sample('tagged-worksheet'), speed('260'), click('#play'))],
  ['It has limits. Finding questions uses a simple rule that misses some. Order in untagged files is a guess. And no blind user has tested it yet.', 'Limits section', all(home, scrollToSection('.limits'))],
  ['Everything runs in your browser. Nothing is uploaded, there is no account, and no AI model reads your file.', 'Back to the top', all(home, (page) => page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })))],
  ['Earshot. Before you share a worksheet, hear how far away question one really is.', 'Start screen', async () => {}],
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
  defaultViewport: { width: 1440, height: 810 },
});
const starts = [];
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4719/', { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => !document.getElementById('demo-toggle').hidden);
  await page.addStyleTag({ content: 'body[data-view=report]{height:calc(100vh - 92px)!important}body[data-view=start]{padding-bottom:92px}#caption{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);width:max-content;max-width:96%;background:#000e;color:#fff;font:600 20px/1.35 system-ui;padding:10px 18px;border-radius:10px;text-align:center;z-index:9}' });
  await page.evaluate(() => { const c = document.createElement('p'); c.id = 'caption'; document.body.append(c); });
  const recorder = await page.screencast({ path: `${out}screen.webm`, ffmpegPath: '/opt/homebrew/bin/ffmpeg' });
  const began = Date.now();
  for (const [i, [line, , act]] of scenes.entries()) {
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
const spokenForm = (line) => line.replaceAll('P D F', 'PDF').replace('P A C', 'PAC');
await writeFile(`${root}docs/video-script.md`, `# Demo video script

To record it in your own voice, read these lines over the screen capture. \`node scripts/capture.mjs\` rebuilds
\`dist-video/demo.mp4\` and this file (needs Google Chrome, ffmpeg and macOS \`say\`).

| # | On screen | Line |
|---|---|---|
${scenes.map(([line, shown], i) => `| ${i + 1} | ${shown} | ${spokenForm(line)} |`).join('\n')}
`);
console.log('wrote dist-video/demo.mp4 and docs/video-script.md');
