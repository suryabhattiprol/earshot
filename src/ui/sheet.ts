// Draws PDF pages with an overlay that marks blocks, questions and the path read so far.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { analyze, type Analysis, type Rect } from '../core/analyze.ts';
import { findQuestions, type Question } from '../core/cost.ts';
import { el, svg, reducedMotion } from './dom.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_PAGES = 12;

export interface Doc {
  pdf: pdfjs.PDFDocumentProxy;
  analysis: Analysis;
  questions: Question[];
}

export async function openPdf(data: Uint8Array): Promise<Doc> {
  const pdf = await pdfjs.getDocument({
    data,
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
  }).promise;
  const analysis = await analyze(pdf, pdfjs.OPS as unknown as Record<string, number>, MAX_PAGES);
  return { pdf, analysis, questions: findQuestions(analysis.units) };
}

export async function renderPage(pdf: pdfjs.PDFDocumentProxy, n: number, cssWidth: number) {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * Math.min(2, window.devicePixelRatio || 1) });
  const canvas = el('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  return { canvas, base };
}

type Box = { x: number; y: number; w: number; h: number };

function toBox(rects: Rect[], viewport: pdfjs.PageViewport): Box {
  // Two opposite corners per rectangle are enough, including on rotated pages.
  const pts = rects.flatMap((r) => [viewport.convertToViewportPoint(r[0], r[1]), viewport.convertToViewportPoint(r[2], r[3])]);
  const xs = pts.map((p) => Number(p[0]));
  const ys = pts.map((p) => Number(p[1]));
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

export interface Sheet {
  /** Mark everything up to block `i` as heard. -1 clears. */
  show(i: number): void;
  cover(on: boolean): void;
}

export async function mountSheet(holder: HTMLElement, doc: Doc, pageLimit = MAX_PAGES): Promise<Sheet> {
  const { pdf, analysis, questions } = doc;
  const units = analysis.units;
  const count = Math.min(analysis.pages.length, pageLimit);
  const boxes: (Box | null)[] = units.map(() => null);
  const marks: (SVGGElement | null)[] = units.map(() => null);
  const views: { root: SVGSVGElement; trail: SVGPolylineElement }[] = [];
  const nodes: HTMLElement[] = [];

  for (let n = 1; n <= count; n++) {
    const { canvas, base } = await renderPage(pdf, n, 760);
    const root = svg('svg', { viewBox: `0 0 ${base.width} ${base.height}` });
    const trail = svg('polyline', { class: 'trail' });
    const layer = svg('g');
    root.append(layer, trail);
    units.forEach((unit, i) => {
      if (unit.page !== n) return;
      const b = toBox(unit.rects.length ? unit.rects : [[0, 0, 0, 0]], base);
      boxes[i] = b;
      const q = questions.findIndex((x) => x.unit === i);
      const g = svg('g', { class: `unit${unit.missingAlt ? ' missing' : ''}${q >= 0 ? ' question' : ''}` });
      g.append(svg('rect', { x: b.x - 3, y: b.y - 2, width: b.w + 6, height: b.h + 4, rx: 3 }));
      const step = svg('g', { class: 'step', transform: `translate(${Math.max(9, b.x - 11)}, ${b.y + Math.min(b.h / 2, 9)})` });
      const num = svg('text', { y: 2.6 });
      num.textContent = String(i + 1);
      step.append(svg('circle', { r: 7.5 }), num);
      g.append(step);
      if (unit.missingAlt) {
        const flag = svg('g', { class: 'flag', transform: `translate(${b.x + b.w / 2}, ${b.y + b.h / 2})` });
        const text = svg('text', { y: 3.5 });
        text.textContent = 'No description';
        flag.append(svg('rect', { x: -44, y: -9, width: 88, height: 18, rx: 9 }), text);
        g.append(flag);
      }
      marks[i] = g;
      layer.append(g);
    });
    const wrap = el('div', '', 'page');
    wrap.append(canvas, root);
    nodes.push(wrap);
    views.push({ root, trail });
  }
  holder.replaceChildren(...nodes);

  return {
    cover: (on) => holder.classList.toggle('covered', on),
    show(i) {
      views.forEach((view, p) => {
        const points: string[] = [];
        for (let k = 0; k <= i; k++) {
          const b = boxes[k];
          if (b && units[k].page === p + 1) points.push(`${Math.max(9, b.x - 11)},${b.y + Math.min(b.h / 2, 9)}`);
        }
        view.trail.setAttribute('points', points.join(' '));
      });
      marks.forEach((node, k) => {
        node?.classList.toggle('read', k <= i);
        node?.classList.toggle('current', k === i);
      });
      const box = boxes[i];
      if (i < 0) holder.scrollTo({ top: 0 });
      if (!box) return;
      // Scroll only the page column, so the tape, tabs and player stay put.
      const view = views[units[i].page - 1].root;
      const scale = view.getBoundingClientRect().height / view.viewBox.baseVal.height;
      const y = view.getBoundingClientRect().top - holder.getBoundingClientRect().top + holder.scrollTop + (box.y + box.h / 2) * scale;
      if (Math.abs(y - (holder.scrollTop + holder.clientHeight / 2)) > holder.clientHeight * 0.3) {
        holder.scrollTo({ top: y - holder.clientHeight / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
    },
  };
}
