import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { analyze } from '../src/core/analyze.ts';
import { findQuestions } from '../src/core/cost.ts';

async function load(name) {
  const data = new Uint8Array(await readFile(new URL(`../public/samples/${name}.pdf`, import.meta.url)));
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
  return analyze(doc, pdfjs.OPS);
}

test('tagged worksheet follows the order of the source document', async () => {
  const a = await load('tagged-worksheet');
  assert.equal(a.tagged, 'yes');
  const headings = a.units.filter((u) => u.kind === 'heading').map((u) => u.text);
  assert.deepEqual(headings, ['Cell Transport Worksheet', 'Part A: Reading', 'Part B: Questions', 'Part C: Data', 'Part D: Extension']);
  const questions = findQuestions(a.units);
  assert.deepEqual(questions.map((q) => q.label.slice(0, 2)), ['1.', '2.', '3.', '4.', '5.', '6.']);
  for (const q of questions) assert.ok(q.presses > 0 && q.presses <= q.linear);
});

test('tagged worksheet flags exactly the one picture without a description', async () => {
  const a = await load('tagged-worksheet');
  const figures = a.units.filter((u) => u.kind === 'figure');
  assert.equal(figures.length, 2);
  assert.equal(figures.filter((f) => f.missingAlt).length, 1);
  assert.ok(figures.every((f) => f.rects.length > 0), 'every figure has a position');
});

test('image-heavy sheet has four undescribed pictures out of five', async () => {
  const a = await load('image-heavy');
  const figures = a.units.filter((u) => u.kind === 'figure');
  assert.equal(figures.length, 5);
  assert.equal(figures.filter((f) => f.missingAlt).length, 4);
});

test('untagged worksheet is labelled and still finds the questions', async () => {
  const a = await load('untagged-worksheet');
  assert.equal(a.tagged, 'no');
  assert.equal(a.units.filter((u) => u.kind === 'heading').length, 0);
  assert.equal(findQuestions(a.units).length, 6);
  assert.equal(a.units.filter((u) => u.missingAlt).length, 2);
});

test('every block sits inside its page', async () => {
  for (const name of ['tagged-worksheet', 'untagged-worksheet', 'image-heavy']) {
    const a = await load(name);
    for (const u of a.units) {
      const [, , width, height] = a.pages[u.page - 1].view;
      assert.ok(u.rects.length, `${name}: "${u.text.slice(0, 30)}" has no position`);
      for (const [x1, y1, x2, y2] of u.rects) assert.ok(x1 >= -1 && y1 >= -1 && x2 <= width + 1 && y2 <= height + 1, `${name}: outside page`);
    }
  }
});

test('exam numbering without punctuation counts, numbered instructions do not', () => {
  const block = (text) => ({ page: 1, kind: 'text', text, rects: [] });
  const found = findQuestions([
    block('1. Work the question and find an answer.'),
    block('2. Do not leave a blank box.'),
    block('1 The diagram below represents a cell.'),
    block('(1) glucose can be excreted'),
    block('2 Which expression is equivalent to x?'),
    block('5 the neat, trim lines of the house'),
  ]);
  assert.deepEqual(found.map((q) => q.unit), [2, 4]);
});

test('a question whose choices come after diagram labels is still found', () => {
  const block = (text) => ({ page: 1, kind: 'text', text, rects: [] });
  const found = findQuestions([block('1 The diagram below shows a cell.'), block('nucleus'), block('membrane'), block('(1) glucose can be excreted')]);
  assert.deepEqual(found.map((q) => q.unit), [0]);
});
