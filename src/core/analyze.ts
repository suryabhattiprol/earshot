// Shared by the web app and the audit script, so the demo and the evidence use one implementation.

/** PDF user space: [x1, y1, x2, y2] with y growing upward. */
export type Rect = [number, number, number, number];

export interface Unit {
  page: number; // 1-based
  kind: 'heading' | 'text' | 'figure';
  text: string; // what gets read; alt text for figures
  rects: Rect[];
  missingAlt?: boolean;
  level?: number;
}

export interface Analysis {
  tagged: 'yes' | 'partial' | 'no';
  pages: { view: Rect }[];
  units: Unit[];
  /** Share of visible, non-artifact characters that the reading path never visits. */
  skippedTextShare: number;
}

type Matrix = [number, number, number, number, number, number];
type Ops = Record<string, number>;

const BLOCK = /^(P|H|H[1-6]|Title|LI|TD|TH|Caption|BlockQuote|TOCI|BibEntry|Note)$/;
const HEADING = /^(H|H[1-6]|Title)$/;
const MIN_IMAGE = 24; // points; anything smaller is treated as decoration

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const mcidOf = (id: string) => Number(/_mc(\d+)$/.exec(id)?.[1] ?? -1);

const union = (rects: Rect[]): Rect => [
  Math.min(...rects.map((r) => r[0])),
  Math.min(...rects.map((r) => r[1])),
  Math.max(...rects.map((r) => r[2])),
  Math.max(...rects.map((r) => r[3])),
];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** An image fills the unit square under the current transform. */
const imageRect = (m: Matrix): Rect => {
  const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  return union(pts.map(([x, y]) => [x, y, x, y] as Rect));
};

interface Span { text: string; rects: Rect[]; artifact: boolean }

function readText(items: any[]) {
  const byMcid = new Map<number, Span>();
  const all: { str: string; rect: Rect; eol: boolean; artifact: boolean; mcid: number; height: number }[] = [];
  const stack: { mcid: number; artifact: boolean }[] = [];
  for (const item of items) {
    if (item.type === 'beginMarkedContent' || item.type === 'beginMarkedContentProps') {
      stack.push({ mcid: item.id ? mcidOf(item.id) : -1, artifact: item.tag === 'Artifact' });
      continue;
    }
    if (item.type === 'endMarkedContent') { stack.pop(); continue; }
    const mcid = [...stack].reverse().find((s) => s.mcid >= 0)?.mcid ?? -1;
    const artifact = stack.some((s) => s.artifact);
    const [, , , d, x, y] = item.transform;
    const height = item.height || Math.abs(d);
    const rect: Rect = [x, y - height * 0.25, x + item.width, y + height * 0.95];
    const visible = item.str.trim() !== '' && item.width > 0;
    all.push({ str: item.str, rect, eol: item.hasEOL, artifact, mcid, height: visible ? height : 0 });
    if (mcid < 0) continue;
    const span = byMcid.get(mcid) ?? { text: '', rects: [], artifact };
    span.text += item.str + (item.hasEOL ? ' ' : '');
    if (visible) span.rects.push(rect);
    byMcid.set(mcid, span);
  }
  return { byMcid, all };
}

interface Image { rect: Rect; mcid: number; artifact: boolean }

function readImages(fnArray: number[], argsArray: any[], OPS: Ops): Image[] {
  const paint = new Set(
    ['paintImageXObject', 'paintInlineImageXObject', 'paintImageMaskXObject', 'paintImageXObjectRepeat'].map((n) => OPS[n]),
  );
  const images: Image[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: Matrix[] = [];
  const marks: { mcid: number; artifact: boolean }[] = [];
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    if (fn === OPS.save) saved.push(ctm);
    else if (fn === OPS.restore) ctm = saved.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = multiply(ctm, args as Matrix);
    else if (fn === OPS.paintFormXObjectBegin) { saved.push(ctm); if (args?.[0]) ctm = multiply(ctm, Array.from(args[0]) as Matrix); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = saved.pop() ?? ctm;
    else if (fn === OPS.beginMarkedContent) marks.push({ mcid: -1, artifact: args?.[0] === 'Artifact' });
    else if (fn === OPS.beginMarkedContentProps) {
      marks.push({ mcid: typeof args[1] === 'number' ? args[1] : -1, artifact: args[0] === 'Artifact' });
    } else if (fn === OPS.endMarkedContent) marks.pop();
    else if (paint.has(fn)) {
      const rect = imageRect(ctm);
      if (rect[2] - rect[0] < MIN_IMAGE || rect[3] - rect[1] < MIN_IMAGE) continue;
      images.push({
        rect,
        mcid: [...marks].reverse().find((m) => m.mcid >= 0)?.mcid ?? -1,
        artifact: marks.some((m) => m.artifact),
      });
    }
  }
  return images;
}

/** Follow the structure tree depth first: this is the order a screen reader uses for a tagged PDF. */
function taggedUnits(page: number, tree: any, spans: Map<number, Span>, images: Image[]) {
  const units: Unit[] = [];
  const visited = new Set<number>();
  let current: Unit | null = null;

  const flush = () => {
    if (current) {
      current.text = squash(current.text);
      if (current.kind === 'figure' || current.text) units.push(current);
    }
    current = null;
  };
  const take = (mcid: number) => {
    visited.add(mcid);
    current ??= { page, kind: 'text', text: '', rects: [] };
    const span = spans.get(mcid);
    if (span) {
      if (current.kind !== 'figure') current.text += ` ${span.text}`;
      current.rects.push(...span.rects);
    }
    for (const image of images) if (image.mcid === mcid) current.rects.push(image.rect);
  };

  const walk = (node: any) => {
    if (!node) return;
    if (node.type === 'content') { take(mcidOf(node.id)); return; }
    const role: string = node.role ?? '';
    const figure = role === 'Figure' || role === 'Formula';
    if (figure) {
      flush();
      const alt = squash(node.alt ?? '');
      current = { page, kind: 'figure', text: alt, rects: [], missingAlt: !alt };
      (node.children ?? []).forEach(walk);
      if (!current!.rects.length && node.bbox) current!.rects.push(node.bbox as Rect);
      flush();
      return;
    }
    if (BLOCK.test(role) && current?.kind !== 'figure') {
      flush();
      const heading = HEADING.test(role);
      current = { page, kind: heading ? 'heading' : 'text', text: '', rects: [], ...(heading && { level: Number(role[1]) || 1 }) };
      (node.children ?? []).forEach(walk);
      flush();
      return;
    }
    (node.children ?? []).forEach(walk);
  };
  walk(tree);
  flush();

  // An image that is neither in the tree nor marked as decoration is silently skipped by a screen reader.
  for (const image of images) {
    if (!image.artifact && !visited.has(image.mcid)) insertByPosition(units, { page, kind: 'figure', text: '', rects: [image.rect], missingAlt: true });
  }
  return { units, visited };
}

/** Put an item after the last block on the same page that starts above it. */
function insertByPosition(units: Unit[], unit: Unit) {
  const top = unit.rects[0][3];
  let at = 0;
  units.forEach((u, i) => {
    if (u.page < unit.page || (u.page === unit.page && u.rects.length && union(u.rects)[3] >= top)) at = i + 1;
  });
  units.splice(at, 0, unit);
}

/** No tags: a screen reader has to guess. We guess with the order the PDF draws its text. */
function untaggedUnits(page: number, all: ReturnType<typeof readText>['all'], images: Image[]) {
  const units: Unit[] = [];
  let text = '';
  let rects: Rect[] = [];
  let last: { rect: Rect; height: number } | null = null;
  const flush = () => {
    if (squash(text)) units.push({ page, kind: 'text', text: squash(text), rects });
    text = '';
    rects = [];
  };
  for (const item of all) {
    if (item.artifact) continue;
    if (!item.height) { text += item.str || (item.eol ? ' ' : ''); continue; }
    if (last) {
      const drop = last.rect[1] - item.rect[1];
      // A new block starts on a large vertical gap, a jump back up, or a change of text size.
      if (drop > last.height * 1.75 || drop < -last.height * 1.2 || Math.abs(item.height - last.height) > 1.5) flush();
    }
    text += item.str + (item.eol ? ' ' : '');
    rects.push(item.rect);
    last = item;
  }
  flush();
  for (const image of images) {
    if (!image.artifact) insertByPosition(units, { page, kind: 'figure', text: '', rects: [image.rect], missingAlt: true });
  }
  return units;
}

const hasContent = (node: any): boolean => node?.type === 'content' || (node?.children ?? []).some(hasContent);

export async function analyze(doc: any, OPS: Ops, maxPages = 40): Promise<Analysis> {
  const pages: Analysis['pages'] = [];
  const units: Unit[] = [];
  let visible = 0;
  let skipped = 0;
  let taggedPages = 0;
  let textPages = 0;

  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const page = await doc.getPage(n);
    pages.push({ view: page.view as Rect });
    const [tree, content, ops] = await Promise.all([
      page.getStructTree(),
      page.getTextContent({ includeMarkedContent: true }),
      page.getOperatorList(),
    ]);
    const text = readText(content.items);
    const images = readImages(ops.fnArray, ops.argsArray, OPS);
    const real = text.all.filter((i) => !i.artifact && i.height);
    const chars = real.reduce((sum, i) => sum + i.str.length, 0);
    visible += chars;
    if (chars) textPages++;

    if (hasContent(tree)) {
      if (chars) taggedPages++;
      const result = taggedUnits(n, tree, text.byMcid, images);
      units.push(...result.units);
      skipped += real.filter((i) => !result.visited.has(i.mcid)).reduce((sum, i) => sum + i.str.length, 0);
    } else {
      units.push(...untaggedUnits(n, text.all, images));
    }
  }

  const tagged = taggedPages === 0 ? 'no' : taggedPages < textPages ? 'partial' : 'yes';
  return { tagged, pages, units, skippedTextShare: visible ? skipped / visible : 0 };
}
