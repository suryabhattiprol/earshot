// The home page example: the same real worksheet twice, one fully visible and one uncovered as it is read.
import { listeningSeconds, spoken } from '../core/cost.ts';
import { $, clock, reducedMotion } from './dom.ts';
import { mountSheet, openPdf } from './sheet.ts';

export async function startDemo() {
  const data = new Uint8Array(await (await fetch('/samples/tagged-worksheet.pdf')).arrayBuffer());
  const doc = await openPdf(data);
  await mountSheet($('see-sheet'), doc, 1);
  const holder = $('demo-sheet');
  const sheet = await mountSheet(holder, doc, 1);
  sheet.cover(true);

  const target = doc.questions[0];
  const toggle = $<HTMLButtonElement>('demo-toggle');
  let i = 0;
  let timer: number | undefined;
  let paused = reducedMotion();
  let onStart = true;
  let inView = false; // the example sits below the upload box, so it waits to be scrolled to

  const draw = () => {
    sheet.show(i);
    const found = i >= target.unit;
    $('demo-line').textContent = found
      ? `Question 1 at last, after ${clock(listeningSeconds(target.wordsBefore, 180))} of listening.`
      : `Now reading ${i + 1} of ${target.unit + 1}: “${spoken(doc.analysis.units[i])}”`;
    $('demo-line').classList.toggle('found', found);
  };
  const tick = () => {
    clearTimeout(timer);
    if (paused || !onStart || !inView) return;
    timer = window.setTimeout(() => {
      i = i >= target.unit ? 0 : i + 1;
      draw();
      tick();
    }, i >= target.unit ? 4000 : 1200);
  };
  const label = () => (toggle.textContent = paused ? 'Play the example' : 'Pause the example');
  toggle.addEventListener('click', () => {
    paused = !paused;
    label();
    tick();
  });
  toggle.hidden = false;
  if (paused) i = 2; // a still picture that shows the idea
  draw();
  label();
  new IntersectionObserver(
    ([entry]) => {
      inView = entry.isIntersecting;
      tick();
    },
    { threshold: 0.3 },
  ).observe(holder);

  return (on: boolean) => {
    onStart = on;
    tick();
  };
}
