// Reads blocks aloud one after another. Falls back to a timer when muted or when speech never reports back.
import type { Unit } from '../core/analyze.ts';
import { listeningSeconds, spoken, words } from '../core/cost.ts';

export function createPlayer(options: {
  wpm: () => number;
  onBlock: (i: number) => void;
  onState: (playing: boolean) => void;
}) {
  let units: Unit[] = [];
  let current = -1;
  let last = 0;
  let playing = false;
  let muted = false;
  let run = 0; // bumps on every stop, so late speech callbacks are ignored
  let timer: number | undefined;

  const stop = () => {
    run++;
    playing = false;
    clearTimeout(timer);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    options.onState(false);
  };

  const say = (i: number, done: () => void) => {
    const token = run;
    const text = spoken(units[i]);
    const expected = listeningSeconds(Math.max(words(text), 2), options.wpm()) * 1000;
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
    utterance.rate = Math.min(3, Math.max(0.5, options.wpm() / 180));
    utterance.onend = finish;
    utterance.onerror = finish;
    speechSynthesis.speak(utterance);
    timer = window.setTimeout(finish, expected * 1.6 + 2500);
  };

  const show = (i: number) => {
    current = i;
    options.onBlock(i);
  };

  const play = (from: number, to = units.length - 1) => {
    stop();
    if (!units.length) return;
    playing = true;
    last = to;
    options.onState(true);
    const step = (i: number) => {
      show(i);
      say(i, () => (i >= last ? stop() : step(i + 1)));
    };
    step(Math.max(0, from));
  };

  return {
    play,
    stop,
    load(next: Unit[]) {
      stop();
      units = next;
      show(-1);
    },
    toggle: () => (playing ? stop() : play(current >= units.length - 1 ? 0 : current + 1)),
    /** Jump to a block and read just that one. */
    seek(i: number) {
      stop();
      if (!units.length) return;
      show(Math.min(units.length - 1, Math.max(0, i)));
      say(current, () => {});
    },
    step(delta: number) {
      this.seek(current + delta);
    },
    setMuted(on: boolean) {
      muted = on;
      if (playing) play(current, last);
    },
    /** Restart the current block, for example after a speed change. */
    refresh: () => playing && play(current, last),
  };
}
