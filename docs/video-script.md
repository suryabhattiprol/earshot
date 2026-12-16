# Demo video script

To record it in your own voice, read these lines over the screen capture. `node scripts/capture.mjs` rebuilds
`dist-video/demo.mp4` (needs Google Chrome, ffmpeg and macOS `say`).

| # | On screen | Line |
|---|---|---|
| 1 | Tagged worksheet | A sighted student looks at this worksheet and sees question one straight away. A blind student has to listen their way there. |
| 2 | Unread blocks hidden, playback running | Hide everything the screen reader has not reached yet, and press play. This is all they have so far, one block at a time, in the order the file decides. |
| 3 | The path line | The glowing line is the path through the page. Each tag in the PDF points at a piece of the page, and Earshot joins the two. |
| 4 | Headline number | Then it counts the cost. Four key presses to the first question if you know to jump by headings, and much longer if you listen straight through. |
| 5 | Jumping to question 3 | Every question gets its own price. Listen your way to the third one. |
| 6 | Untagged sheet | This is the same sheet, saved without tags. There are no headings to jump to, and the reading order is a guess. The cost goes up. |
| 7 | Picture-heavy sheet | And this sheet is mostly pictures. Four of the five have no description, so a screen reader can only say: image. |
| 8 | How to fix this file | The app tells a teacher what to fix: turn tags on, use real headings, and describe the pictures. |
| 9 | Audit findings banner | We ran the same code on seventy PDFs from public education agencies. Thirty six percent had no tags. Two thirds had no headings. On exams and worksheets, the median was twenty key presses to reach the first detected question. |
| 10 | Audit findings banner | Listening straight through, that median is over two minutes, before the first question even starts. |
| 11 | Playback running | PAC and Acrobat can already show reading order. What Earshot adds is the moving path, the voice, and the price of every question. |
| 12 | Limits panel | It has limits. Finding questions uses a simple rule that can miss some. Order in untagged files is a guess. And no blind user has tested it yet. |
| 13 | Top of results | Everything runs in your browser. Nothing is uploaded, there is no account, and no AI model reads your file. |
| 14 | Closing view | Earshot. Before you post a worksheet, hear how far away question one really is. |
