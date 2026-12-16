# Earshot

**A sighted student glances at question 1. A blind student has to listen their way there.**

**Try it: https://earshot-ruddy.vercel.app**

Drop in a school PDF. Earshot draws the path a screen reader takes through the page, reads it aloud, and counts
the key presses needed to reach each question. It flags pictures that have no description and says what to fix.

Everything runs in the browser. There is no server, no account, no key and no AI model. Your file is not uploaded.

## What you see

- A plain verdict: how many key presses away question 1 is, and how much listening comes before it.
- **The listening tape:** everything that gets read, in order, sized by how long it takes to say, with questions,
  headings and undescribed pictures marked. Click or use the arrow keys to move along it.
- The page, with the reading path drawn on it. An audio-player bar reads it aloud, and "Cover unread" hides
  whatever the listener has not heard yet.
- **Questions:** choose one to hear everything on the way to it.
- **Fix it:** what to change, in steps a teacher can follow.
- **Reading order:** the exact text that is read, line by line.

The type is [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), designed by the Braille
Institute for low-vision readers. It is served with the app, so no request goes to a font service.

## Run it

Needs Node 24 or newer.

```bash
npm install
npm run dev
```

```bash
npm test
```

`npm run samples` reprints the three sample worksheets (needs Google Chrome).

## How it works

- [pdf.js](https://github.com/mozilla/pdf.js) reads the file.
- Tagged PDFs are read in the order of their structure tree. Each tag is joined to its place on the page through
  marked content ids. Pictures that are not in the tree, and are not marked as decoration, are reported as missing.
- PDFs without tags are grouped into blocks in drawing order, and labelled as a guess.
- **Key presses** is the shorter of two routes: block by block from the top, or heading key then block by block.
- The analysis code in `src/core` is shared by the web app, the tests and the audit.

## What we found in 70 public PDFs

Run on 2026-12-16. Full per-file results are in [evidence/summary.json](evidence/summary.json).

| Publisher | Files | No tags | No headings | Has a picture with no description | Median presses to first question | Median listening at 180 wpm |
|---|---|---|---|---|---|---|
| New York State Education Department, Regents exams | 35 | 60% | 97% | 71% | 20 (35 files) | 140 s |
| Massachusetts DESE, MCAS released items | 18 | 0% | 0% | 0% | 21 (12 files) | 317 s |
| US National Archives, classroom worksheets | 9 | 0% | 89% | 0% | 14 (9 files) | 22 s |
| Indiana Department of Education, handouts | 8 | 50% | 63% | 75% | not counted | not counted |
| **All** | **70** | **36%** | **67%** | **44%** | **20** (56 files) | **142 s** (56 files) |

Read these with care:

- **This is not a random sample of school documents.** It is four public agencies, and New York is half the files.
  The publishers differ a lot: every Massachusetts file was tagged and had headings.
- The files were chosen by a fixed rule (the first N PDF links on each index page), not picked by hand.
  See [scripts/audit/make-sources.mjs](scripts/audit/make-sources.mjs).
- Indiana handouts are not exams or worksheets, so they are left out of the question columns.
- The tagged or untagged verdict matched `pdfinfo` on 70 of 70 files. That checks the tag flag only, not reading order.
- Untagged files have no headings and no picture descriptions by definition, so they count in those columns too.

To rerun (downloads to a temporary folder and deletes it afterwards):

```bash
node scripts/audit/make-sources.mjs
```

```bash
npm run audit
```

## What is not new, and what is

Seeing a PDF's reading order is **not new**. [PAC](https://pac.pdf-accessibility.org/) has a screen reader preview
and Adobe Acrobat has a Reading Order tool. What Earshot adds is aimed at a teacher, not an accessibility specialist:
the path animated and spoken over the page, and a price in key presses for each question. We did not find another
tool that does this, which is not proof that none exists.

## Limits

- No screen reader user has tested it. It is a model of one way of moving through a file.
- Question detection is a simple rule. It misses some questions, and sometimes picks up only the end of one.
- The heading route assumes the listener already knows which heading to stop at, so it is a best case.
- Listening time assumes hearing everything. Experienced users skim and listen much faster.
- Some maths comes out garbled because of how the PDF encodes its symbols.
- The web app shows the first 12 pages. The audit reads up to 40.
- It does not run text recognition, so a scanned page shows as pictures with no text.
- It is not a PDF/UA or WCAG compliance checker.

## Why now

Under the US Department of Justice rule for ADA Title II, state and local government web content, including
documents such as PDFs, has to meet WCAG 2.1 AA by **April 26, 2027** for public entities serving 50,000 or more
people, and by **April 26, 2028** for smaller ones and special districts
([Federal Register](https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm)).
The rule has exceptions, so check how it applies to your documents.

## How it was made

Built for Ryze Hacks 2026. **AI disclosure:** Claude (Anthropic), run through Claude Code, was used to brainstorm
and critique the idea, and wrote the code, tests, audit scripts, sample worksheets and first drafts of this text
under my direction. The app itself uses no AI.

## Licences

The sample worksheets in `public/samples` are CC0. Audited PDFs belong to their publishers and are not included.
Dependencies keep their own licences. The font is under the SIL Open Font License.
