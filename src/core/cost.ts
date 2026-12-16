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

// "3. Which...", "Question 3: ...", or the exam style "3 The diagram..." with no punctuation.
const NUMBERED = /^(?:(?:question|q)\s*\.?\s*)?\d{1,3}\s*[.):]?\s+(?=[A-Z“"(])/;
const ASKS = /^(Which|What|How|Why|Who|Where|When|Explain|Identify|Describe|Solve|Find|Determine|State|Name|Estimate|Design|Label|Calculate|Compare)\b/;
const CHOICE = /^(\(1\)|A[.)])\s/;

/**
 * A block counts as a question if it ends in a question mark, or if it is numbered and also asks something,
 * starts with a command word, or is followed by answer choices. Numbered instruction lists do not count.
 */
function isQuestion(units: Unit[], i: number): boolean {
  const { kind, text } = units[i];
  if (kind !== 'text' || /^\(\d\)/.test(text) || CHOICE.test(text)) return false;
  if (/\?[”"')]?\s*$/.test(text)) return true;
  const number = NUMBERED.exec(text);
  if (!number) return false;
  const body = text.slice(number[0].length);
  if (/\?(\s|$)/.test(body) || ASKS.test(body)) return true;
  // Choices may follow a diagram and its labels, but not another numbered block.
  for (const next of units.slice(i + 1, i + 7)) {
    if (CHOICE.test(next.text)) return true;
    if (NUMBERED.test(next.text)) return false;
  }
  return false;
}

export const words = (text: string) => (text.match(/\S+/g) ?? []).length;

/** What is spoken for one block, so timings include the announcement of undescribed images. */
export const spoken = (unit: Unit) =>
  unit.kind === 'figure' ? (unit.missingAlt ? 'Image. No description.' : `Image. ${unit.text}`) : unit.text;

export function findQuestions(units: Unit[]): Question[] {
  const found = units.map((u, i) => ({ u, i })).filter(({ i }) => isQuestion(units, i));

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
