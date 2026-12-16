// Turns an analysed file into the verdict, the question list, the fixes and the reading order.
import { listeningSeconds, spoken } from '../core/cost.ts';
import { $, clock, el, plural } from './dom.ts';
import type { Doc } from './sheet.ts';

export interface Actions {
  listenTo(unit: number): void;
  seek(unit: number): void;
}

const stats = (doc: Doc) => {
  const units = doc.analysis.units;
  return {
    units,
    headings: units.filter((u) => u.kind === 'heading').length,
    textBlocks: units.filter((u) => u.kind !== 'figure').length,
    missing: units.map((u, i) => ({ u, i })).filter(({ u }) => u.missingAlt),
  };
};

export function showVerdict(doc: Doc, wpm: number) {
  const { analysis: a, questions } = doc;
  const { units, headings, textBlocks, missing } = stats(doc);
  const first = questions[0];
  const listen = (wordCount: number) => clock(listeningSeconds(wordCount, wpm));
  const all = units.reduce((sum, u) => sum + (spoken(u).match(/\S+/g)?.length ?? 0), 0);

  if (!textBlocks) {
    $('verdict').textContent = 'A screen reader gets no words from this file.';
    $('verdict-sub').textContent = 'It is probably a scan: pictures of pages with no text behind them.';
  } else if (first) {
    $('verdict').textContent = first.presses === 1 ? 'Question 1 is 1 key press away.' : `Question 1 is ${first.presses} key presses away.`;
    $('verdict-sub').textContent = first.wordsBefore
      ? `Read straight through, ${listen(first.wordsBefore)} of listening comes first.`
      : 'It is the first thing a screen reader says.';
  } else {
    $('verdict').textContent = `No questions found in ${plural(units.length, 'block')}.`;
    $('verdict-sub').textContent = `Reading the whole file aloud takes about ${listen(all)}.`;
  }

  const facts: [string, 'good' | 'bad' | ''][] = [];
  if (textBlocks) {
    if (a.tagged === 'yes') facts.push(['Tagged', 'good']);
    else facts.push([a.tagged === 'partial' ? 'Only partly tagged, so some of the order is a guess' : 'No tags, so the order is a guess', 'bad']);
    facts.push([headings ? `${plural(headings, 'heading')} to jump between` : 'No headings to jump between', headings ? 'good' : 'bad']);
  }
  facts.push([missing.length ? `${plural(missing.length, 'picture')} with no description` : 'No pictures missing a description', missing.length ? 'bad' : 'good']);
  if (a.tagged !== 'no' && a.skippedTextShare > 0.02) facts.push([`${Math.round(a.skippedTextShare * 100)}% of the visible text may never be read`, 'bad']);
  if (doc.pdf.numPages > a.pages.length) facts.push([`Showing the first ${a.pages.length} of ${doc.pdf.numPages} pages`, '']);
  $('facts').replaceChildren(...facts.map(([text, tone]) => el('li', text, tone)));
}

export function showQuestions(doc: Doc, wpm: number, actions: Actions) {
  if (!doc.questions.length) {
    $('questions').replaceChildren(el('li', 'No questions were detected. Use Reading order to step through the file.', 'empty'));
    return;
  }
  $('questions').replaceChildren(
    ...doc.questions.map((q, n) => {
      const button = el('button');
      button.type = 'button';
      const route = q.viaHeadings !== null && q.viaHeadings < q.linear ? `using headings (${q.linear} without)` : 'block by block';
      const cost = el('span', '', 'q-cost');
      cost.append(el('strong', plural(q.presses, 'key press', 'key presses')), ` ${route}, up to ${clock(listeningSeconds(q.wordsBefore, wpm))} of listening`);
      button.append(el('span', String(n + 1), 'q-number'), el('span', q.label.replace(/^\s*\d{1,3}\s*[.):]?\s+/, ''), 'q-text'), cost);
      button.addEventListener('click', () => actions.listenTo(q.unit));
      const item = el('li');
      item.append(button);
      return item;
    }),
  );
}

export function showFixes(doc: Doc, actions: Actions) {
  const { analysis: a } = doc;
  const { headings, textBlocks, missing } = stats(doc);
  const fixes: HTMLElement[] = [];
  const fix = (title: string, why: string, how: string) => {
    const item = el('li');
    item.append(el('h2', title), el('p', why), el('p', how, 'how'));
    fixes.push(item);
    return item;
  };

  if (!textBlocks) {
    fix('Add real text', 'A scan is only a picture, so there is nothing to read aloud.', 'Share the original document, or run text recognition (OCR) on the scan.');
  } else if (a.tagged !== 'yes') {
    fix(
      'Export the file with tags',
      'Tags tell a screen reader what order to read in, and what is a heading.',
      'Word for Windows: File, Save As, PDF, Options, then tick "Document structure tags for accessibility". Word for Mac: File, Save As, PDF, then choose "Best for electronic distribution and accessibility".',
    );
  }
  if (textBlocks && !headings) {
    fix('Use heading styles', 'With headings, a student can jump to "Questions" without hearing everything above it.', 'On the Home tab, give each section title Heading 1 or Heading 2. Bold or large text does not count.');
  }
  if (missing.length) {
    const item = fix(
      `Describe ${plural(missing.length, 'picture')}`,
      'Without a description the student hears only "image", or nothing.',
      'In Word, right-click the picture and choose View Alt Text. If it is only decoration, mark it as decorative.',
    );
    const list = el('p', '', 'show-list');
    missing.slice(0, 12).forEach(({ u, i }, n) => {
      const button = el('button', `Show picture ${n + 1}, page ${u.page}`);
      button.type = 'button';
      button.addEventListener('click', () => actions.seek(i));
      list.append(button);
    });
    item.append(list);
  }
  if (!fixes.length) {
    fix('Nothing to fix that Earshot can see', 'The file has tags, headings and a description on every picture.', 'Earshot cannot judge whether the descriptions are any good. Read them in the Reading order tab.');
  }
  $('fixes').replaceChildren(...fixes);
  $('fix-count').textContent = !textBlocks || a.tagged !== 'yes' || !headings || missing.length ? String(fixes.length) : '';
}

export function showOrder(doc: Doc, actions: Actions) {
  $('transcript').replaceChildren(
    ...doc.analysis.units.map((unit, i) => {
      const button = el('button', spoken(unit), unit.missingAlt ? 'bad' : unit.kind === 'heading' ? 'is-heading' : '');
      button.type = 'button';
      button.addEventListener('click', () => actions.seek(i));
      const item = el('li');
      item.append(button);
      return item;
    }),
  );
}

export function setupTabs() {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const select = (tab: HTMLButtonElement) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')!).hidden = !on;
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!delta) return;
      e.preventDefault();
      const next = tabs[(i + delta + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  });
  return () => select(tabs[0]);
}
