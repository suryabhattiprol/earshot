import type { Unit } from './analyze.ts';

export interface Question {
  unit: number; // index into units
  label: string;
  /** One press per block, straight from the top. */
  linear: number;
  /** Best case using the heading key, assuming the listener already knows which heading to stop at. */
  viaHeadings: number | null;
  presses: number;
  /** Words spoken if the listener goes straight through, up to the start of the question. */
  wordsBefore: number;
}

const NUMBERED = /^(?:(?:question|q)\s*\.?\s*)?(\d{1,3})\s*[.):]\s+\S/i;

export const words = (text: string) => (text.match(/\S+/g) ?? []).length;

/** What is spoken for one block, so timings include the announcement of undescribed images. */
export const spoken = (unit: Unit) =>
  unit.kind === 'figure' ? (unit.missingAlt ? 'Image. No description.' : `Image. ${unit.text}`) : unit.text;

/** Numbered items first; if a document has none, fall back to blocks that end in a question mark. */
export function findQuestions(units: Unit[]): Question[] {
  const numbered = units.map((u, i) => ({ u, i })).filter(({ u }) => u.kind === 'text' && NUMBERED.test(u.text));
  const found = numbered.length ? numbered : units.map((u, i) => ({ u, i })).filter(({ u }) => u.kind === 'text' && /\?\s*$/.test(u.text));

  return found.map(({ u, i }) => {
    const linear = i + 1;
    let heading = -1;
    for (let k = i - 1; k >= 0 && heading < 0; k--) if (units[k].kind === 'heading') heading = k;
    const viaHeadings = heading < 0 ? null : units.slice(0, heading + 1).filter((x) => x.kind === 'heading').length + (i - heading);
    return {
      unit: i,
      label: u.text.length > 90 ? `${u.text.slice(0, 87)}...` : u.text,
      linear,
      viaHeadings,
      presses: viaHeadings === null ? linear : Math.min(linear, viaHeadings),
      wordsBefore: units.slice(0, i).reduce((sum, x) => sum + words(spoken(x)), 0),
    };
  });
}

export const listeningSeconds = (wordCount: number, wordsPerMinute: number) => (wordCount / wordsPerMinute) * 60;
