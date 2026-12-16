// Builds sources.json from public index pages. The rule is mechanical (newest first, fixed count per page)
// so files are not hand-picked for how they score.
import { writeFile } from 'node:fs/promises';

const headers = { 'user-agent': 'Mozilla/5.0 (accessibility audit)' };
const links = async (url) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const html = await res.text();
  return [...new Set([...html.matchAll(/href\s*=\s*["']([^"'#]+\.pdf)/gi)].map((m) => new URL(m[1].replace(/&amp;/g, '&'), res.url).href))];
};

const groups = [
  ...['livingenvironment', 'algebraone', 'geometryre', 'chemistry', 'earthscience', 'hsela', 'USHistoryGov'].map((s) => ({
    publisher: 'New York State Education Department (Regents exams)', page: `https://www.nysedregents.org/${s}/`,
    keep: (u) => /-exam\.pdf$|-examw\.pdf$/i.test(u), count: 5,
  })),
  ...[2026, 2025, 2024].map((y) => ({
    publisher: 'Massachusetts DESE (MCAS released items)', page: `https://www.doe.mass.edu/mcas/${y}/release/`,
    keep: (u) => /g\d+-(ela|math|sci|ste)[^/]*\.pdf$/i.test(u) && !/spanish/i.test(u), count: 6,
  })),
  { publisher: 'US National Archives (classroom worksheets)', page: 'https://www.archives.gov/education/lessons/worksheets', keep: () => true, count: 9 },
  { publisher: 'Indiana Department of Education (family and school handouts)', page: 'https://www.in.gov/doe/students/assessment/ilearn/', keep: () => true, count: 8, notAWorksheet: true },
];

const sources = [];
for (const g of groups) {
  try {
    const found = (await links(g.page)).filter(g.keep).slice(0, g.count);
    sources.push(...found.map((url) => ({ publisher: g.publisher, index: g.page, url, ...(g.notAWorksheet && { notAWorksheet: true }) })));
    console.log(found.length, g.page);
  } catch (e) {
    console.log('FAILED', g.page, e.message);
  }
}
const unique = [...new Map(sources.map((s) => [s.url, s])).values()];
await writeFile(new URL('sources.json', import.meta.url), `${JSON.stringify(unique, null, 2)}\n`);
console.log('total', unique.length);
