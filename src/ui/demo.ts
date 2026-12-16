// The start screen's live demonstration: a real sample worksheet, uncovered one block at a time.
import { listeningSeconds, spoken } from '../core/cost.ts';
import { $, clock, reducedMotion } from './dom.ts';
import { mountSheet, openPdf } from './sheet.ts';

export async function startDemo() {
  const data = new Uint8Array(await (await fetch('/samples/tagged-worksheet.pdf')).arrayBuffer());
  const doc = await openPdf(data);
  const holder = $('demo-sheet');
  const sheet = await mountSheet(holder, doc, 1);
  sheet.cover(true);

  const target = doc.questions[0];
  const toggle = $<HTMLButtonElement>('demo-toggle');
  let i = 0;
  let timer: number | undefined;
  let paused = reducedMotion();
  let visible = true;

  const draw = () => {
    sheet.show(i);
    if (i === 0) $('demo-line').textContent = 'Question 1 is on this page, in yellow. Listen for it.';
    else if (i >= target.unit) $('demo-line').textContent = `Question 1, after ${clock(listeningSeconds(target.wordsBefore, 180))} of listening.`;
    else $('demo-line').textContent = `“${spoken(doc.analysis.units[i])}”`;
    holder.classList.toggle('found', i >= target.unit);
  };
  const tick = () => {
    clearTimeout(timer);
    if (paused || !visible) return;
    timer = window.setTimeout(() => {
      i = i >= target.unit ? 0 : i + 1;
      draw();
      tick();
    }, i >= target.unit ? 4000 : i === 0 ? 2200 : 1100);
  };
  const label = () => (toggle.textContent = paused ? 'Play the demo' : 'Pause the demo');
  toggle.addEventListener('click', () => {
    paused = !paused;
    label();
    tick();
  });
  toggle.hidden = false;
  if (paused) i = 2; // a still picture that shows the idea
  draw();
  label();
  tick();

  return (on: boolean) => {
    visible = on;
    tick();
  };
}
