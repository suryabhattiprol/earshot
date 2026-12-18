# Devpost submission (Ryze Hacks 2026), submitted Dec 17

Deadline: **Friday Dec 18, 1:45 AM CST** (Thursday Dec 17, 11:45 PM PST).

## Form fields

- **Project name:** Earshot
- **Tagline:** Hear your worksheet the way a blind student does. See how far away question 1 is, and what to fix.
- **Category:** Accessible Education
- **Ryze Submission ID:** RYZE-5FHUT5 (the draft currently has this typed as the project name; move it here)
- **GitHub repo or live app:** https://earshot-ruddy.vercel.app (code: https://github.com/suryabhattiprol/earshot)
- **Video:** https://youtu.be/6r3IKY7yJa0 (unlisted)
- **Built with:** TypeScript, Vite, pdf.js, SVG, Web Speech API, Node.js, Claude Code
- **Teammates:** none (solo)

## About the project

### Inspiration

A worksheet looks simple when you can see it. Your eyes jump straight to question 1. A screen reader cannot jump
unless the file gives it something to jump to, so the student may sit through the title, the reminders, the reading
passage and the captions first. Teachers rarely hear that, because nothing on the page looks wrong.

### What it does

Upload a school PDF. Earshot tells you how many key presses away question 1 is, then shows why: a "listening tape"
of everything read aloud, in order, with questions, headings and undescribed pictures marked, next to the page with
the reading path drawn on it. Play it like audio, cover what has not been heard yet, or pick a question and hear the
whole walk to it. A Fix it tab says what to change. Nothing is uploaded: it all runs in your browser.

### How we built it

pdf.js reads the file. For tagged PDFs, Earshot walks the structure tree and joins each tag to its place on the page
through marked content ids. Untagged PDFs are grouped in drawing order and labelled as a guess. The same code runs in
the web app, the tests and an audit script.

We ran it on 70 PDFs from four public education agencies. 36% had no tags, 67% had no headings, and across 56 exams
and worksheets the median was 20 key presses to the first detected question, about two minutes of listening straight
through. This is not a random sample: half the files are New York Regents exams, and the publishers differ a lot.

### Challenges

Finding questions was harder than expected. The first version counted numbered instructions as questions and missed
exam numbering with no punctuation. We fixed it by reading the detected question for a sample of files and adding
tests for the cases that failed.

### What we learned

A tagged file is not automatically an easy file. Every Massachusetts file we checked was tagged and had headings, and
the median there was still 21 key presses to the first question.

### What it does not do

Seeing reading order is not new (PAC and Acrobat can show it). Earshot adds the animated, spoken path and a price per
question. No screen reader user has tested it, question detection misses some, and it is not a compliance checker.

### What is next

Testing with screen reader users, comparing its order against VoiceOver and NVDA, and better question detection.

### AI disclosure

Claude (Anthropic), run through Claude Code, was used to brainstorm and critique the idea, and wrote the code, tests,
audit scripts, sample worksheets, demo video script and first drafts of this text under my direction. The app itself
uses no AI. The demo video is a captioned screen recording of the live site. The read-aloud voice in it is the macOS system voice the browser used, rendered from the app's own playback and added to the recording. The music is from the YouTube Audio Library.
