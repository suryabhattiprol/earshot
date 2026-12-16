// Downloads each source to a temporary folder, analyses it with the same code the web app uses,
// writes aggregate results to evidence/, and deletes the downloads.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { analyze } from '../../src/core/analyze.ts';
import { findQuestions, listeningSeconds } from '../../src/core/cost.ts';

const root = new URL('../../', import.meta.url);
const assets = (dir) => fileURLToPath(new URL(`node_modules/pdfjs-dist/${dir}/`, root));
const sources = JSON.parse(await readFile(new URL('sources.json', import.meta.url), 'utf8'));
const temp = join(tmpdir(), 'earshot-audit');
await mkdir(temp, { recursive: true });

let hasPdfinfo = true;
try { execFileSync('pdfinfo', ['-v'], { stdio: 'ignore' }); } catch { hasPdfinfo = false; }

const results = [];
const failures = [];
for (const [i, source] of sources.entries()) {
  const file = join(temp, `${i}.pdf`);
  try {
    const res = await fetch(source.url, { headers: { 'user-agent': 'Mozilla/5.0 (accessibility audit)' }, signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.length > 50e6) throw new Error('larger than 50 MB');
    if (String.fromCharCode(...data.slice(0, 5)) !== '%PDF-') throw new Error('not a PDF');
    await writeFile(file, data);
    const independent = hasPdfinfo ? /^Tagged:\s+yes/m.test(execFileSync('pdfinfo', [file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) : null;
    const task = pdfjs.getDocument({ data, cMapUrl: assets('cmaps'), standardFontDataUrl: assets('standard_fonts'), wasmUrl: assets('wasm'), verbosity: 0 });
    const doc = await task.promise;
    const a = await analyze(doc, pdfjs.OPS);
    const questions = findQuestions(a.units);
    const first = questions[0];
    results.push({
      url: source.url,
      publisher: source.publisher,
      worksheet: !source.notAWorksheet,
      pages: doc.numPages,
      pagesAnalysed: a.pages.length,
      tagged: a.tagged,
      taggedFlagFromPdfinfo: independent,
      blocks: a.units.length,
      headings: a.units.filter((u) => u.kind === 'heading').length,
      picturesWithoutDescription: a.units.filter((u) => u.missingAlt).length,
      textBlocks: a.units.filter((u) => u.kind !== 'figure').length,
      skippedTextShare: Number(a.skippedTextShare.toFixed(3)),
      questions: questions.length,
      firstQuestionPage: first ? a.units[first.unit].page : null,
      pressesToFirstQuestion: first?.presses ?? null,
      secondsToFirstQuestionAt180: first ? Math.round(listeningSeconds(first.wordsBefore, 180)) : null,
    });
    await task.destroy();
    console.log(i + 1, '/', sources.length, a.tagged, source.url.split('/').pop());
  } catch (e) {
    failures.push({ url: source.url, reason: String(e.message ?? e) });
    console.log(i + 1, '/', sources.length, 'FAILED', e.message);
  } finally {
    await rm(file, { force: true });
  }
}
await rm(temp, { recursive: true, force: true });

const quantile = (values, q) => {
  const s = [...values].sort((x, y) => x - y);
  if (!s.length) return null;
  const at = (s.length - 1) * q;
  return Math.round(s[Math.floor(at)] + (s[Math.ceil(at)] - s[Math.floor(at)]) * (at - Math.floor(at)));
};
const share = (rows, test) => ({ count: rows.filter(test).length, of: rows.length, percent: rows.length ? Math.round((100 * rows.filter(test).length) / rows.length) : 0 });
const summarise = (rows) => {
  // Question cost only means something for files a student has to answer.
  const asked = rows.filter((r) => r.worksheet && r.pressesToFirstQuestion !== null);
  return {
    files: rows.length,
    untagged: share(rows, (r) => r.tagged === 'no'),
    partlyTagged: share(rows, (r) => r.tagged === 'partial'),
    noHeadings: share(rows, (r) => r.headings === 0),
    withUndescribedPictures: share(rows, (r) => r.picturesWithoutDescription > 0),
    filesWithAQuestion: asked.length,
    medianPressesToFirstQuestion: quantile(asked.map((r) => r.pressesToFirstQuestion), 0.5),
    p90PressesToFirstQuestion: quantile(asked.map((r) => r.pressesToFirstQuestion), 0.9),
    medianSecondsToFirstQuestionAt180: quantile(asked.map((r) => r.secondsToFirstQuestionAt180), 0.5),
  };
};
const publishers = [...new Set(results.map((r) => r.publisher))];
const compared = results.filter((r) => r.taggedFlagFromPdfinfo !== null);
const summary = {
  date: new Date().toISOString().slice(0, 10),
  listed: sources.length,
  overall: summarise(results),
  byPublisher: Object.fromEntries(publishers.map((p) => [p, summarise(results.filter((r) => r.publisher === p))])),
  pdfinfoAgreement: compared.length ? share(compared, (r) => r.taggedFlagFromPdfinfo === (r.tagged !== 'no')) : null,
  failures,
  files: results,
};
await writeFile(new URL('evidence/summary.json', root), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify({ overall: summary.overall, agreement: summary.pdfinfoAgreement, failures: failures.length }, null, 1));
