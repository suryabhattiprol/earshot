/// <reference types="vite/client" />
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './style.css';
import audit from '../evidence/summary.json';
import { spoken } from './core/cost.ts';
import { startDemo } from './ui/demo.ts';
import { $, el, plural } from './ui/dom.ts';
import { createPlayer } from './ui/player.ts';
import { setupTabs, showFixes, showOrder, showQuestions, showVerdict, type Actions } from './ui/report.ts';
import { mountSheet, openPdf, renderPage, type Doc, type Sheet } from './ui/sheet.ts';
import { createTape, type Tape } from './ui/tape.ts';

const SAMPLES: Record<string, string> = {
  'tagged-worksheet': 'Tagged worksheet',
  'untagged-worksheet': 'Same sheet, no tags',
  'image-heavy': 'Picture-heavy sheet',
};

const wpm = () => Number($<HTMLSelectElement>('wpm').value);
let doc: Doc | null = null;
let sheet: Sheet | null = null;
let tape: Tape | null = null;
let ownFile: { data: Uint8Array; name: string } | null = null;
let ticket = 0;
let demoVisible: (on: boolean) => void = () => {};

const resetTabs = setupTabs();

const player = createPlayer({
  wpm,
  onBlock(i) {
    sheet?.show(i);
    tape?.set(i);
    const units = doc?.analysis.units ?? [];
    $('now-count').textContent = i < 0 ? 'Ready' : `Block ${i + 1} of ${units.length}`;
    $('now-text').textContent = i < 0 ? 'Press play to hear this file the way a screen reader reads it.' : spoken(units[i]);
    [...$('transcript').querySelectorAll('button')].forEach((b, n) => b.toggleAttribute('aria-current', n === i));
  },
  onState(playing) {
    $('play').classList.toggle('playing', playing);
    $('play-label').textContent = playing ? 'Pause' : 'Play';
  },
});

const actions: Actions = {
  listenTo: (unit) => player.play(0, unit),
  seek: (unit) => player.seek(unit),
};

function view(name: 'start' | 'report') {
  document.body.dataset.view = name;
  $('start').hidden = name !== 'start';
  $('report').hidden = name !== 'report';
  $('again').hidden = $('filename').hidden = name !== 'report';
  demoVisible(name === 'start');
  if (name === 'start') player.stop();
}

function fail(message: string) {
  history.replaceState(null, '', location.pathname);
  view('start');
  $('error').textContent = message;
  $('error').hidden = false;
  $('status').textContent = message;
}

async function report(load: () => Promise<Uint8Array>, name: string) {
  const mine = ++ticket;
  player.stop();
  view('report');
  scrollTo(0, 0);
  $('report').classList.add('loading');
  $('error').hidden = true;
  $('filename').textContent = name;
  $('verdict').textContent = 'Reading your file.';
  $('verdict-sub').textContent = 'This happens on your computer.';
  $('facts').replaceChildren();
  try {
    const next = await openPdf(await load());
    if (mine !== ticket) return;
    const nextSheet = await mountSheet($('pages'), next);
    if (mine !== ticket) return;
    doc = next;
    sheet = nextSheet;
    $('report').classList.remove('loading');
    const units = doc.analysis.units;
    tape = createTape($('tape'), units, doc.questions, (i) => player.seek(i), wpm());
    showVerdict(doc, wpm());
    showQuestions(doc, wpm(), actions);
    showFixes(doc, actions);
    showOrder(doc, actions);
    resetTabs();
    player.load(units);
    sheet.cover($('blind').getAttribute('aria-pressed') === 'true');
    const missing = units.filter((u) => u.missingAlt).length;
    $('status').textContent = `${name}: ${plural(units.length, 'block')} in reading order, ${plural(doc.questions.length, 'question')} found, ${plural(missing, 'picture')} without a description.`;
    $('verdict').focus({ preventScroll: true });
  } catch (error: any) {
    if (mine !== ticket) return;
    fail(
      error?.name === 'PasswordException'
        ? 'That PDF has a password, so it cannot be read. Save a copy without one and try again.'
        : 'That file could not be read as a PDF. Choose a different file, or export it to PDF again.',
    );
    console.warn(error);
  }
}

function route() {
  const [, sample] = /^#sample\/([\w-]+)$/.exec(location.hash) ?? [];
  if (sample && SAMPLES[sample]) {
    report(async () => new Uint8Array(await (await fetch(`/samples/${sample}.pdf`)).arrayBuffer()), SAMPLES[sample]);
  } else if (location.hash === '#file' && ownFile) {
    const file = ownFile;
    report(async () => file.data.slice(), file.name);
  } else {
    ticket++;
    view('start');
  }
}

const go = (hash: string) => {
  history.pushState(null, '', hash || location.pathname);
  route();
};

async function openFile(file?: File | null) {
  if (!file) return;
  ownFile = { data: new Uint8Array(await file.arrayBuffer()), name: file.name };
  go('#file');
}

document.querySelectorAll<HTMLButtonElement>('[data-sample]').forEach((b) => b.addEventListener('click', () => go(`#sample/${b.dataset.sample}`)));
const input = $<HTMLInputElement>('file');
input.addEventListener('change', () => {
  openFile(input.files?.[0]);
  input.value = '';
});
$('again').addEventListener('click', () => go(''));
$('home').addEventListener('click', (e) => {
  e.preventDefault();
  go('');
});
addEventListener('popstate', route);
addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  openFile(e.dataTransfer?.files[0]);
});

const toggle = (id: string, apply: (on: boolean) => void) =>
  $(id).addEventListener('click', () => {
    const on = $(id).getAttribute('aria-pressed') !== 'true';
    $(id).setAttribute('aria-pressed', String(on));
    apply(on);
  });
$('play').addEventListener('click', () => player.toggle());
$('back').addEventListener('click', () => player.step(-1));
$('next').addEventListener('click', () => player.step(1));
toggle('mute', (on) => player.setMuted(on));
toggle('blind', (on) => sheet?.cover(on));
$('wpm').addEventListener('change', () => {
  if (!doc) return;
  tape?.speed(wpm());
  showVerdict(doc, wpm());
  showQuestions(doc, wpm(), actions);
  player.refresh();
});

// The findings are drawn from the audit output, so the page cannot drift from the evidence.
const o = audit.overall;
const findings = [
  [o.noHeadings.count, 'had no headings, so there was nothing to jump to'],
  [o.withUndescribedPictures.count, 'had a picture with no description'],
  [o.untagged.count, 'had no tags, so the reading order is left to chance'],
] as const;
$('units').replaceChildren(
  ...findings.map(([count, text]) => {
    const row = el('div', '', 'finding');
    const marks = el('div', '', 'marks');
    marks.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < o.files; i++) marks.append(el('i', '', i < count ? 'on' : ''));
    const sentence = el('p');
    sentence.append(el('strong', `${count} of ${o.files}`), ` ${text}.`);
    row.append(sentence, marks);
    return row;
  }),
);
$('found').textContent = `${o.files} PDFs from four public education agencies, half of them New York Regents exams, so this is not a random sample. Across ${o.filesWithAQuestion} exams and worksheets, the middle file needed ${o.medianPressesToFirstQuestion} key presses to reach its first detected question.`;

async function drawThumbnails() {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>('[data-sample] canvas')) {
    const id = canvas.closest<HTMLElement>('[data-sample]')!.dataset.sample!;
    const { pdf } = await openPdf(new Uint8Array(await (await fetch(`/samples/${id}.pdf`)).arrayBuffer()));
    const page = await renderPage(pdf, 1, 170);
    canvas.width = page.canvas.width;
    canvas.height = page.canvas.height;
    canvas.getContext('2d')!.drawImage(page.canvas, 0, 0);
  }
}

route();
drawThumbnails()
  .then(startDemo)
  .then((setVisible) => {
    demoVisible = setVisible;
    demoVisible(document.body.dataset.view === 'start');
  })
  .catch((error) => console.warn('The demo could not start.', error));
