// The listening tape: every block in the order it is heard, sized by how long it takes to say.
import type { Unit } from '../core/analyze.ts';
import { listeningSeconds, spoken, words, type Question } from '../core/cost.ts';
import { clock, el } from './dom.ts';

export interface Tape {
  set(i: number): void;
  speed(wpm: number): void;
}

export function createTape(root: HTMLElement, units: Unit[], questions: Question[], onSeek: (i: number) => void, wpm: number): Tape {
  const weights = units.map((u) => Math.max(words(spoken(u)), 3));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const starts: number[] = [];
  weights.reduce((sum, w) => (starts.push(sum), sum + w), 0);
  const at = (i: number) => `${(100 * starts[i]) / total}%`;

  const flags = el('div', '', 'tape-flags');
  const track = el('div', '', 'tape-track');
  const bracket = el('div', '', 'tape-bracket');
  const head = el('div', '', 'tape-head');
  head.hidden = true;

  const segments = units.map((u, i) => {
    const kind = u.missingAlt ? 'missing' : questions.some((q) => q.unit === i) ? 'question' : u.kind === 'heading' ? 'heading' : '';
    const seg = el('span', '', `seg ${kind}`.trim());
    seg.style.flexGrow = String(weights[i]);
    return seg;
  });
  track.classList.toggle('dense', units.length > 90);
  track.append(...segments, head);

  questions.forEach((q, n) => {
    const flag = el('span', String(n + 1));
    flag.style.left = at(q.unit);
    flags.append(flag);
  });
  // Hide flag numbers that would sit on top of the one before.
  const thin = () => {
    let edge = -Infinity;
    for (const flag of flags.children as HTMLCollectionOf<HTMLElement>) {
      flag.style.visibility = 'visible';
      const box = flag.getBoundingClientRect();
      if (box.left < edge + 2) flag.style.visibility = 'hidden';
      else edge = box.right;
    }
  };

  const first = questions[0];
  if (first) {
    bracket.style.setProperty('--to', at(first.unit));
    bracket.append(el('span'));
  }
  const speed = (value: number) => {
    const label = bracket.querySelector('span');
    if (label && first) label.textContent = first.wordsBefore ? `${clock(listeningSeconds(first.wordsBefore, value))} of listening before question 1` : 'Question 1 is read first';
  };
  speed(wpm);

  root.replaceChildren(flags, track, bracket);
  root.setAttribute('aria-valuemin', '1');
  root.setAttribute('aria-valuemax', String(Math.max(1, units.length)));
  new ResizeObserver(thin).observe(track);

  const indexAt = (clientX: number) => {
    const box = track.getBoundingClientRect();
    const word = ((clientX - box.left) / box.width) * total;
    let i = 0;
    while (i < units.length - 1 && starts[i + 1] <= word) i++;
    return i;
  };
  let current = -1;
  root.onpointerdown = (e) => onSeek(indexAt(e.clientX));
  root.onkeydown = (e) => {
    const next = { ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, Home: 0, End: units.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onSeek(next);
  };

  return {
    speed,
    set(i) {
      current = i;
      segments.forEach((s, k) => s.classList.toggle('heard', k <= i));
      head.hidden = i < 0;
      if (i >= 0) head.style.left = `${(100 * (starts[i] + weights[i])) / total}%`;
      root.setAttribute('aria-valuenow', String(Math.max(1, i + 1)));
      root.setAttribute('aria-valuetext', i < 0 ? 'Not started' : `Block ${i + 1} of ${units.length}: ${spoken(units[i]).slice(0, 100)}`);
    },
  };
}
