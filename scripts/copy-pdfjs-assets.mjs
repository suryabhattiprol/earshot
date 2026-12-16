// pdf.js needs these at run time for some fonts and image formats in PDFs that people bring.
import { cp } from 'node:fs/promises';
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp(new URL(`../node_modules/pdfjs-dist/${dir}`, import.meta.url), new URL(`../public/pdfjs/${dir}`, import.meta.url), { recursive: true });
}
