/// <reference types="vite/client" />
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { analyze, type Analysis, type Rect, type Unit } from './core/analyze.ts';
import { findQuestions, listeningSeconds, spoken, words, type Question } from './core/cost.ts';
import audit from '../evidence/summary.json';
import './style.css';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MAX_PAGES = 12;
const SVG = 'http://www.w3.org/2000/svg';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Box = { x: number; y: number; w: number; h: number };
interface PageView { svg: SVGSVGElement; trail: SVGPolylineElement; marks: SVGGElement }

let analysis: Analysis | null = null;
let questions: Question[] = [];
let boxes: Box[] = [];
let views: PageView[] = [];
let current = -1;
let stopAt = 0;
let playing = false;
let muted = false;
let run = 0; // bumps on every stop, so late speech callbacks are ignored
let timer: number | undefined;
let loading = 0;

const wpm = () => Number($<HTMLInputElement>('wpm').value);
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word.endsWith('s') ? 'es' : 's'}`;

function toBox(rects: Rect[], viewport: any): Box {
  // Two opposite corners per rectangle are enough, including on rotated pages.
  const pts: number[][] = rects.flatMap((r) => [viewport.convertToViewportPoint(r[0], r[1]), viewport.convertToViewportPoint(r[2], r[3])]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

async function open(data: Uint8Array, name: string) {
  const ticket = ++loading;
  stop();
  $('status').textContent = `Reading ${name}.`;
  try {
    const doc = await pdfjs.getDocument({
      data,
      cMapUrl: '/pdfjs/cmaps/',
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/',
    }).promise;
    const result = await analyze(doc, pdfjs.OPS as unknown as Record<string, number>, MAX_PAGES);
    if (ticket !== loading) return;

    const pageNodes: HTMLElement[] = [];
    const nextViews: PageView[] = [];
    const viewports: any[] = [];
    for (let n = 1; n <= result.pages.length; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const sharp = page.getViewport({ scale: Math.min(2, window.devicePixelRatio || 1) * 1.25 });
      const canvas = el('canvas');
      canvas.width = sharp.width;
      canvas.height = sharp.height;
      await page.render({ canvas, viewport: sharp }).promise;
      const overlay = svg('svg', { viewBox: `0 0 ${base.width} ${base.height}` });
      const trail = svg('polyline', { class: 'trail' });
      const marks = svg('g');
      overlay.append(marks, trail);
      const wrap = el('div', '', 'page');
      wrap.append(canvas, overlay);
      pageNodes.push(wrap);
      nextViews.push({ svg: overlay, trail, marks });
      viewports.push(base);
    }
    if (ticket !== loading) return;

    analysis = result;
    views = nextViews;
    boxes = result.units.map((u) => toBox(u.rects.length ? u.rects : [[0, 0, 0, 0]], viewports[u.page - 1]));
    questions = findQuestions(result.units);
    $('pages').replaceChildren(...pageNodes);
    drawMarks();
    showResults(name, doc.numPages);
    show(-1);
  } catch (error: any) {
    if (ticket !== loading) return;
    $('status').textContent =
      error?.name === 'PasswordException' ? 'That PDF is password protected, so it cannot be read.' : `Could not read that file: ${error?.message ?? error}`;
  }
}

function drawMarks() {
  if (!analysis) return;
  analysis.units.forEach((unit, i) => {
    const b = boxes[i];
    const g = svg('g', { class: `unit${unit.missingAlt ? ' missing' : ''}` });
    g.append(svg('rect', { x: b.x - 3, y: b.y - 2, width: b.w + 6, height: b.h + 4, rx: 4 }));
    const badge = svg('g', { class: 'badge', transform: `translate(${b.x - 3}, ${b.y - 2})` });
    const label = svg('text', { y: 3 });
    label.textContent = String(i + 1);
    badge.append(svg('circle', { r: 8 }), label);
    g.append(badge);
    if (unit.missingAlt) {
      const note = svg('text', { class: 'flag', x: b.x + b.w / 2, y: b.y + b.h / 2 });
      note.textContent = 'NO DESCRIPTION';
      g.append(note);
    }
    views[unit.page - 1].marks.append(g);
  });
}

function showResults(name: string, totalPages: number) {
  const a = analysis!;
  const images = a.units.filter((u) => u.missingAlt).length;
  const textBlocks = a.units.filter((u) => u.kind !== 'figure').length;
  const headings = a.units.filter((u) => u.kind === 'heading').length;
  const first = questions[0];

  const verdict = $('verdict');
  verdict.replaceChildren();
  if (first) {
    const big = el('p', '', 'headline');
    big.append(el('strong', String(first.presses)), ` key ${first.presses === 1 ? 'press' : 'presses'} to reach the first detected question`);
    const listen = el('p', '', 'note');
    listen.id = 'headline-listen';
    verdict.append(big, listen);
  }
  const facts = el('ul', '', 'facts');
  const fact = (text: string, bad = false) => facts.append(el('li', text, bad ? 'bad' : ''));
  if (!textBlocks) fact('No readable text at all. This is probably a scan, and a screen reader gets nothing from it.', true);
  else if (a.tagged === 'no') fact('No tags. The reading order shown here is a guess, and there are no headings to jump between.', true);
  else {
    if (a.tagged === 'partial') fact('Only some pages are tagged. The order on the others is a guess.', true);
    else fact('Tagged: a screen reader follows the order the author set.');
    fact(headings ? `${plural(headings, 'heading')} to jump between.` : 'No headings, so there is nothing to jump to.', !headings);
  }
  fact(images ? `${plural(images, 'picture')} with no description.` : 'Every picture has a description, or there are no pictures.', images > 0);
  if (a.tagged !== 'no' && a.skippedTextShare > 0.02) fact(`${Math.round(a.skippedTextShare * 100)}% of the visible text is outside the tags and may never be read.`, true);
  if (totalPages > a.pages.length) fact(`Only the first ${a.pages.length} of ${totalPages} pages are shown.`);
  verdict.append(facts);

  const fixes: string[] = [];
  if (!textBlocks) fixes.push('Run text recognition on the scan, or share the original document instead.');
  else if (a.tagged !== 'yes') fixes.push('Export again with tags turned on. In Word for Windows: Save As PDF, Options, "Document structure tags for accessibility".');
  if (textBlocks && !headings) fixes.push('Use real heading styles for each part, not just bold or larger text.');
  if (images) fixes.push('Add alternative text to each picture, or mark it as decoration if it carries no information.');
  if (fixes.length) {
    const list = el('ul', '', 'facts');
    list.append(...fixes.map((f) => el('li', f)));
    verdict.append(el('h2', 'How to fix this file'), list);
  }

  showQuestions();
  $('transcript').replaceChildren(
    ...a.units.map((unit, i) => {
      const button = el('button', spoken(unit), unit.missingAlt ? 'bad' : '');
      button.type = 'button';
      button.addEventListener('click', () => { stop(); show(i); say(i, () => {}); });
      const item = el('li');
      item.append(button);
      return item;
    }),
  );
  $('status').textContent = `${name}: ${plural(a.units.length, 'block')} in reading order, ${plural(questions.length, 'question')} found, ${plural(images, 'picture')} without a description.`;
}

function showQuestions() {
  const list = $('questions');
  const headline = document.getElementById('headline-listen');
  if (headline && questions[0]) {
    headline.textContent = `Or up to ${clock(listeningSeconds(questions[0].wordsBefore, wpm()))} of listening, straight through from the top at ${wpm()} words a minute.`;
  }
  if (!questions.length) {
    list.replaceChildren(el('li', 'No questions were detected in this file.'));
    return;
  }
  list.replaceChildren(
    ...questions.map((q) => {
      const item = el('li');
      const head = el('p', '', 'q-head');
      head.append(el('strong', String(q.presses)), ` key ${q.presses === 1 ? 'press' : 'presses'}`);
      const routes = q.viaHeadings === null ? `${q.linear} moving block by block (no heading to jump to)` : `${q.linear} block by block, ${q.viaHeadings} using headings`;
      const listen = `Up to ${clock(listeningSeconds(q.wordsBefore, wpm()))} of listening if read straight through`;
      const hear = el('button', 'Listen your way there');
      hear.type = 'button';
      hear.setAttribute('aria-label', `Listen your way there: ${q.label}`);
      hear.addEventListener('click', () => { stop(); play(0, q.unit); });
      item.append(el('p', q.label, 'q-label'), head, el('p', `${routes}. ${listen}.`, 'q-detail'), hear);
      return item;
    }),
  );
}

/** Highlight block `i` and draw the path travelled to reach it. -1 clears. */
function show(i: number) {
  if (!analysis) return;
  current = i;
  const units = analysis.units;
  views.forEach((view, page) => {
    const points: string[] = [];
    for (let k = 0; k <= i; k++) if (units[k].page === page + 1) points.push(`${boxes[k].x + boxes[k].w / 2},${boxes[k].y + boxes[k].h / 2}`);
    view.trail.setAttribute('points', points.join(' '));
  });
  let k = 0;
  const marks = views.map((v) => [...v.marks.children]);
  const seen = views.map(() => 0);
  for (const unit of units) {
    const node = marks[unit.page - 1][seen[unit.page - 1]++];
    node.classList.toggle('read', k <= i);
    node.classList.toggle('current', k === i);
    k++;
  }
  [...$('transcript').querySelectorAll('button')].forEach((b, n) => b.toggleAttribute('aria-current', n === i));
  $('now-count').textContent = i < 0 ? '' : `Block ${i + 1} of ${units.length}:`;
  $('now-text').textContent = i < 0 ? 'Press play to hear the page the way a screen reader reads it.' : spoken(units[i]);
  if (i >= 0) {
    // Scroll only the page column, so the playback controls and results stay put.
    const holder = $('pages');
    const view = views[units[i].page - 1].svg;
    const scale = view.getBoundingClientRect().height / view.viewBox.baseVal.height;
    const y = view.getBoundingClientRect().top - holder.getBoundingClientRect().top + holder.scrollTop + (boxes[i].y + boxes[i].h / 2) * scale;
    if (Math.abs(y - (holder.scrollTop + holder.clientHeight / 2)) > holder.clientHeight * 0.3) {
      holder.scrollTo({ top: y - holder.clientHeight / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }
}

/** Speak one block, then call `done`. Falls back to a timer when muted or when speech never reports back. */
function say(i: number, done: () => void) {
  const token = run;
  const unit: Unit = analysis!.units[i];
  const text = spoken(unit);
  const expected = listeningSeconds(Math.max(words(text), 2), wpm()) * 1000;
  let finished = false;
  const finish = () => {
    if (finished || token !== run) return;
    finished = true;
    clearTimeout(timer);
    done();
  };
  if (muted || !('speechSynthesis' in window)) {
    timer = window.setTimeout(finish, Math.max(350, expected));
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = Math.min(3, Math.max(0.5, wpm() / 180));
  utterance.onend = finish;
  utterance.onerror = finish;
  speechSynthesis.speak(utterance);
  timer = window.setTimeout(finish, expected * 1.6 + 2500);
}

function play(from: number, to = (analysis?.units.length ?? 0) - 1) {
  if (!analysis?.units.length) return;
  playing = true;
  stopAt = to;
  $('play').textContent = 'Pause';
  const step = (i: number) => {
    show(i);
    say(i, () => (i >= stopAt ? stop() : step(i + 1)));
  };
  step(Math.max(0, from));
}

function stop() {
  run++;
  playing = false;
  clearTimeout(timer);
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  $('play').textContent = 'Play reading order';
}

function move(delta: number) {
  if (!analysis?.units.length) return;
  stop();
  const i = Math.min(analysis.units.length - 1, Math.max(0, current + delta));
  show(i);
  say(i, () => {});
}

const toggle = (id: string, apply: (on: boolean) => void) =>
  $(id).addEventListener('click', () => {
    const on = $(id).getAttribute('aria-pressed') !== 'true';
    $(id).setAttribute('aria-pressed', String(on));
    apply(on);
  });

$('play').addEventListener('click', () => (playing ? stop() : play(current >= (analysis?.units.length ?? 0) - 1 ? 0 : current + 1)));
$('back').addEventListener('click', () => move(-1));
$('next').addEventListener('click', () => move(1));
toggle('mute', (on) => { muted = on; if (playing) { const at = current, to = stopAt; stop(); play(at, to); } });
toggle('blind', (on) => $('pages').classList.toggle('blind', on));
$('wpm').addEventListener('input', () => { $('wpm-out').textContent = String(wpm()); showQuestions(); });

const loadSample = async (id: string) => {
  const response = await fetch(`/samples/${id}.pdf`);
  document.querySelectorAll('[data-sample]').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.sample === id)));
  await open(new Uint8Array(await response.arrayBuffer()), `Sample "${id}"`);
};
document.querySelectorAll<HTMLButtonElement>('[data-sample]').forEach((b) => b.addEventListener('click', () => loadSample(b.dataset.sample!)));

const openFile = async (file?: File | null) => {
  if (!file) return;
  document.querySelectorAll('[data-sample]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  await open(new Uint8Array(await file.arrayBuffer()), file.name);
};
$<HTMLInputElement>('file').addEventListener('change', (e) => openFile((e.target as HTMLInputElement).files?.[0]));
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); openFile(e.dataTransfer?.files[0]); });

// Numbers come straight from the audit output, so the page cannot drift from the evidence.
const o = audit.overall;
$('found').textContent = `We ran this on ${o.files} PDFs from public education agencies: ${o.untagged.percent}% had no tags, ${o.noHeadings.percent}% had no headings, and across ${o.filesWithAQuestion} exams and worksheets the median was ${o.medianPressesToFirstQuestion} key presses to reach the first detected question.`;

loadSample('tagged-worksheet');
