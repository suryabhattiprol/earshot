// Builds the three CC0 sample worksheets by printing our own HTML with the installed Chrome.
import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = new URL('../public/samples/', import.meta.url);

const css = `
  @page { size: Letter; margin: 0.6in; }
  body { font-family: Georgia, serif; font-size: 11.5pt; color: #111; margin: 0; }
  h1 { font-size: 19pt; margin: 0 0 4pt; }
  h2 { font-size: 13.5pt; margin: 14pt 0 6pt; border-bottom: 1px solid #999; }
  p { margin: 0 0 7pt; line-height: 1.4; }
  .meta { color: #444; font-size: 9.5pt; }
  .row { display: flex; gap: 18pt; align-items: flex-start; }
  .row > div { flex: 1; }
  img { display: block; margin: 6pt 0; }
  .banner { background: #e8eef7; padding: 6pt 8pt; font-size: 10pt; }
`;

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>${body}</body></html>`;

// data-pic images are drawn on a canvas in the page so they print as real raster images.
const worksheet = page('Cell Transport Worksheet', `
<h1>Cell Transport Worksheet</h1>
<p class="meta">Riverside Practice School. Biology, period 3. Name: ______ Date: ______</p>
<p class="banner">Reminder: show your reasoning. Late work loses ten points per day. Bring your lab goggles on Friday. The library closes at four.</p>
<h2>Part A: Reading</h2>
<p>Every living cell is surrounded by a membrane that controls what enters and leaves. Small molecules such as oxygen and carbon dioxide cross the membrane by diffusion, moving from where they are crowded to where they are scarce. Water crosses by osmosis, a special case of diffusion through a selectively permeable membrane.</p>
<p>Larger or charged particles often need help. In facilitated diffusion a protein channel provides a path, and no energy is spent. In active transport the cell spends energy to push particles against their concentration gradient.</p>
<img data-pic="membrane" alt="Diagram of a cell membrane: many particles outside, few inside, with an arrow pointing inward." width="300" height="130">
<h2>Part B: Questions</h2>
<p>1. Which process moves water across a selectively permeable membrane?</p>
<p>2. A red blood cell is placed in pure water. What happens to the cell, and why?</p>
<p>3. Name one difference between facilitated diffusion and active transport.</p>
<h2>Part C: Data</h2>
<p>Students measured the mass of potato cores after one hour in salt solutions. Use the chart to answer the questions below.</p>
<img data-pic="chart" width="300" height="140">
<p>4. In which solution did the potato core lose the most mass?</p>
<p>5. Estimate the salt concentration at which the mass would not change.</p>
<h2>Part D: Extension</h2>
<p>6. Design an experiment to test how temperature changes the rate of diffusion. What will you measure?</p>
`);

const imageHeavy = page('Water Cycle Picture Sheet', `
<h1>Water Cycle Picture Sheet</h1>
<p class="meta">Riverside Practice School. Earth science.</p>
<h2>Look at each picture</h2>
<div class="row">
  <div><img data-pic="sun" width="200" height="120"><p>1. What is the energy source shown here?</p></div>
  <div><img data-pic="cloud" width="200" height="120"><p>2. Which stage of the water cycle is this?</p></div>
</div>
<div class="row">
  <div><img data-pic="rain" width="200" height="120"><p>3. What is falling, and where will it go next?</p></div>
  <div><img data-pic="river" alt="A blue river winding between two green hills toward the sea." width="200" height="120"><p>4. How does this water return to the sky?</p></div>
</div>
<h2>Put it together</h2>
<img data-pic="cycle" width="420" height="150">
<p>5. Label the arrows in the diagram above and explain the cycle in two sentences.</p>
`);

// Runs inside Chrome.
async function paintPictures() {
  const draw = {
    membrane(c) {
      c.fillStyle = '#cfe3ff'; c.fillRect(0, 0, 600, 260);
      c.fillStyle = '#b5651d'; c.fillRect(0, 120, 600, 22);
      c.fillStyle = '#123'; for (let i = 0; i < 40; i++) c.fillRect((i * 97) % 590, (i * 53) % 100, 9, 9);
      for (let i = 0; i < 6; i++) c.fillRect((i * 131) % 590, 160 + ((i * 37) % 80), 9, 9);
      c.fillRect(296, 60, 8, 130); c.beginPath(); c.moveTo(280, 190); c.lineTo(320, 190); c.lineTo(300, 225); c.fill();
    },
    chart(c) {
      c.fillStyle = '#fff'; c.fillRect(0, 0, 600, 280); c.fillStyle = '#222'; c.fillRect(50, 140, 530, 3); c.fillRect(50, 20, 3, 240);
      [90, 45, -10, -60, -105].forEach((v, i) => { c.fillStyle = '#3567a8'; c.fillRect(90 + i * 100, v > 0 ? 140 - v : 143, 55, Math.abs(v)); });
      c.fillStyle = '#222'; c.font = '20px sans-serif';
      ['0%', '2%', '4%', '6%', '8%'].forEach((t, i) => c.fillText(t, 100 + i * 100, 272));
    },
    sun(c) { c.fillStyle = '#bfe1ff'; c.fillRect(0, 0, 400, 240); c.fillStyle = '#ffb300'; c.beginPath(); c.arc(200, 120, 70, 0, 7); c.fill(); },
    cloud(c) { c.fillStyle = '#7fb4e6'; c.fillRect(0, 0, 400, 240); c.fillStyle = '#fff'; [[150, 130, 55], [215, 105, 70], [280, 135, 50]].forEach(([x, y, r]) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }); },
    rain(c) { c.fillStyle = '#8a98a8'; c.fillRect(0, 0, 400, 240); c.fillStyle = '#e9edf2'; c.fillRect(80, 30, 240, 60); c.fillStyle = '#1f5fa8'; for (let i = 0; i < 36; i++) c.fillRect(90 + (i * 41) % 220, 100 + (i * 29) % 120, 5, 16); },
    river(c) { c.fillStyle = '#bfe1ff'; c.fillRect(0, 0, 400, 240); c.fillStyle = '#4c8c3f'; c.fillRect(0, 110, 400, 130); c.strokeStyle = '#1f5fa8'; c.lineWidth = 30; c.beginPath(); c.moveTo(190, 110); c.bezierCurveTo(300, 150, 80, 180, 220, 240); c.stroke(); },
    cycle(c) {
      c.fillStyle = '#eef5ff'; c.fillRect(0, 0, 840, 300); c.fillStyle = '#1f5fa8'; c.fillRect(0, 230, 840, 70);
      c.strokeStyle = '#333'; c.lineWidth = 8;
      [[150, 225, 200, 80], [280, 60, 520, 60], [620, 80, 690, 225]].forEach(([a, b, x, y]) => { c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke(); c.beginPath(); c.arc(x, y, 14, 0, 7); c.fillStyle = '#333'; c.fill(); });
    },
  };
  await Promise.all([...document.querySelectorAll('img[data-pic]')].map((img) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width * 2; canvas.height = img.height * 2;
    draw[img.dataset.pic](canvas.getContext('2d'));
    img.src = canvas.toDataURL('image/png');
    return img.decode();
  }));
}

await mkdir(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  for (const [name, html, tagged] of [
    ['tagged-worksheet', worksheet, true],
    ['untagged-worksheet', worksheet, false],
    ['image-heavy', imageHeavy, true],
  ]) {
    const tab = await browser.newPage();
    await tab.setContent(html, { waitUntil: 'load' });
    await tab.evaluate(paintPictures);
    await tab.pdf({ path: fileURLToPath(new URL(`${name}.pdf`, OUT)), format: 'Letter', printBackground: true, tagged, preferCSSPageSize: true });
    await tab.close();
    console.log('wrote', name);
  }
} finally {
  await browser.close();
}
