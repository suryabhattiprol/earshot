// Writes what Earshot predicts for 10 audit files, so a person can compare it with macOS VoiceOver.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { analyze } from '../../src/core/analyze.ts';
import { spoken } from '../../src/core/cost.ts';

const root = new URL('../../', import.meta.url);
const summary = JSON.parse(await readFile(new URL('evidence/summary.json', root), 'utf8'));
const pick = (tagged, publisher, n) => summary.files.filter((f) => f.tagged === tagged && f.publisher.startsWith(publisher)).slice(0, n);
const files = [
  ...pick('yes', 'New York', 2), ...pick('no', 'New York', 2), ...pick('yes', 'Massachusetts', 2),
  ...pick('yes', 'US National', 2), ...pick('no', 'Indiana', 1), ...pick('yes', 'Indiana', 1),
];

let out = `# VoiceOver spot check

For each file: open the link, download it, open it in Preview, turn on VoiceOver (Cmd+F5), and move through
page 1 with Control+Option+Right Arrow. Compare with the order below. Mark each file Same, Mostly or Different.
`;
for (const [i, f] of files.entries()) {
  const data = new Uint8Array(await (await fetch(f.url, { headers: { 'user-agent': 'Mozilla/5.0 (accessibility audit)' } })).arrayBuffer());
  const task = pdfjs.getDocument({ data, verbosity: 0, standardFontDataUrl: fileURLToPath(new URL('node_modules/pdfjs-dist/standard_fonts/', root)) });
  const a = await analyze(await task.promise, pdfjs.OPS, 1);
  out += `\n## ${i + 1}. ${f.publisher} (${f.tagged === 'no' ? 'no tags' : 'tagged'})\n\n${f.url}\n\n`;
  out += a.units.slice(0, 8).map((u, k) => `${k + 1}. ${spoken(u).replaceAll('\u2014', '-').slice(0, 80)}`).join('\n');
  out += '\n\nResult (Same / Mostly / Different):\n';
  await task.destroy();
}
await writeFile(new URL('evidence/voiceover-checklist.md', root), out);
console.log('wrote', files.length, 'files');
