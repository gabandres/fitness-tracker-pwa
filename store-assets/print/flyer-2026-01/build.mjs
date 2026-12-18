#!/usr/bin/env node
// Renders the gym flyer: per language a print PDF (trim + bleed + crop marks),
// an office PDF (no bleed) and a PNG preview, then runs verify.py.
//
//   node build.mjs --tools <dir>        # <dir> has node_modules/{playwright,qrcode}
//
// The tools live OUTSIDE the repo on purpose (README.md §Regenerate): this
// folder adds nothing to the root package.json or lockfile.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const toolsDir = args[args.indexOf('--tools') + 1];
if (!args.includes('--tools') || !toolsDir) {
  console.error('usage: node build.mjs --tools <dir with node_modules/playwright and qrcode> [--python <exe>]');
  process.exit(2);
}
const python = args.includes('--python') ? args[args.indexOf('--python') + 1] : 'python';
const req = createRequire(join(resolve(toolsDir), 'package.json'));
const { chromium } = req('playwright');
const QR = req('qrcode');

const COPY = JSON.parse(readFileSync(join(HERE, 'copy.json'), 'utf8'));
const OUT = join(HERE, 'out');
mkdirSync(OUT, { recursive: true });

// ---------- QR: vector, EC level M, 4-module quiet zone, ink on paper ----------
// M (15% recovery) rather than Q: at a fixed printed size the lower level gives
// a smaller grid (41 vs 49 modules for these URLs), i.e. ~20% bigger modules,
// which is what reach from across a room depends on. NOTES.md §QR.
const QUIET = 4;
function qrSvg(text) {
  const q = QR.create(text, { errorCorrectionLevel: 'M' });
  const n = q.modules.size;
  const d = q.modules.data;
  let path = '';
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!d[y * n + x]) { x++; continue; }
      let run = 1;
      while (x + run < n && d[y * n + x + run]) run++;
      path += `M${x + QUIET} ${y + QUIET}h${run}v1h-${run}z`;
      x += run;
    }
  }
  const size = n + QUIET * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fbfaf7"/><path fill="#15120e" d="${path}"/></svg>`;
  return { svg, version: q.version, modules: n, size };
}

// App icon (store-assets/icon-ember-on-ink.svg), inlined.
const ICON = readFileSync(join(HERE, '..', '..', 'icon-ember-on-ink.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

const ARROW = '<svg viewBox="0 0 30 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M29 8H2M8 2 2 8l6 6"/></svg>';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// copy.json may mark emphasis as **text**
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function art(c, qr) {
  return `
  <div class="art">
    <div class="art-bg"></div>
    <div class="trim">
      <div class="brand"><div class="tile">${ICON}</div><div class="name">Ignia</div></div>
      <div class="topurl">${esc(c.urlShown)}</div>
      <div class="eyebrow">${esc(c.eyebrow)}</div>
      <h1><span class="l1">${esc(c.headline[0])}</span><br><span class="l2">${esc(c.headline[1])}</span></h1>
      <div class="lead">
        <p class="standfirst">${rich(c.standfirst)}</p>
        <p class="free">${esc(c.free)}</p>
        <ol class="points">
          ${c.points.map((p) => `<li><div class="t">${esc(p.title)}</div><div class="b">${esc(p.body)}</div></li>`).join('')}
        </ol>
      </div>
      <div class="phone-clip"><div class="phone front"><div class="screen"><img src="${c.frontShot}" alt="${esc(c.frontAlt)}"><div class="island"></div></div></div></div>
      <div class="card">
        <div class="qr">${qr.svg}</div>
        <div class="cta">
          <div class="kicker">${ARROW}${esc(c.ctaKicker)}</div>
          <div class="big">${esc(c.cta)}</div>
          <div class="plat">${esc(c.platforms)}</div>
          <div class="url">${esc(c.orVisit)}<b>${esc(c.urlShown)}</b></div>
        </div>
      </div>
      <div class="credit"><span>${esc(c.trust)}</span><span>${esc(c.credit)}</span></div>
    </div>
  </div>`;
}

// Crop marks in the slug: they start 0.0625 in outside the bleed (so a mark can
// never print on the trimmed piece) and run to 0.05 in from the sheet edge.
const SLUG = 0.5, BLEED = 0.125;
function cropMarks() {
  const W = 8.5, H = 11, GAP = 0.0625, S = 0.0055, len = SLUG - BLEED - GAP - 0.05;
  const m = [];
  for (const [x0, sx] of [[SLUG, -1], [SLUG + W, 1]]) for (const [y0, sy] of [[SLUG, -1], [SLUG + H, 1]]) {
    const near = BLEED + GAP;
    const hx = sx < 0 ? x0 - near - len : x0 + near;
    const vy = sy < 0 ? y0 - near - len : y0 + near;
    m.push(`<div class="crop" style="left:${hx}in;top:${y0 - S / 2}in;width:${len}in;height:${S}in"></div>`);
    m.push(`<div class="crop" style="left:${x0 - S / 2}in;top:${vy}in;width:${S}in;height:${len}in"></div>`);
  }
  return m.join('');
}

function html(lang, mode) {
  const c = COPY[lang];
  const qr = qrSvg(c.url);
  const pageCss = { print: '9.5in 12in', office: '8.5in 11in', preview: '8.5in 11in' }[mode];
  return { qr, doc: `<!doctype html><html lang="${c.htmlLang}"><head><meta charset="utf-8">
<base href="${pathToFileURL(HERE + '/').href}">
<link rel="stylesheet" href="flyer.css">
<style>@page { size: ${pageCss}; margin: 0; } :root { --office-scale: ${(10.4 / 11).toFixed(4)}; ${c.h1Size ? `--h1-size:${c.h1Size};` : ''} }</style>
</head><body class="mode-${mode}"><div class="page">${art(c, qr)}${mode === 'print' ? cropMarks() : ''}</div></body></html>` };
}

// Runs in the page (preview mode, trim = page). Every text block must sit inside
// the 0.25 in safe zone, nothing above the QR card may run into it, and text in
// the card must stay in the card.
function layoutProblems() {
  const IN = 96, out = [];
  const r = (el) => el.getBoundingClientRect();
  const card = r(document.querySelector('.card'));
  const name = (el) => el.className || el.tagName;
  const texts = [...document.querySelectorAll('.brand, .topurl, .eyebrow, h1 span, .standfirst, .free, .points li, .phone, .card .cta > *, .credit span')];
  for (const el of texts) {
    const b = r(el);
    if (b.left < 0.25 * IN || b.right > 8.25 * IN || b.top < 0.25 * IN || b.bottom > 10.75 * IN) out.push(`${name(el)} outside safe zone`);
    if (!el.closest('.card') && el.closest('.points, .standfirst, .free') && b.bottom > card.top - 0.08 * IN) out.push(`${name(el)} runs into the QR card (${(b.bottom / IN).toFixed(2)} in > ${(card.top / IN).toFixed(2)} in)`);
    if (el.closest('.card') && (b.right > card.right - 0.2 * IN || b.bottom > card.bottom - 0.2 * IN)) out.push(`${name(el)} overflows the card`);
    if (el.closest('.standfirst, .free, .points') && b.right > 4.4 * IN + 1) out.push(`${name(el)} crosses the 4.4 in column line`);
  }
  const phone = r(document.querySelector('.phone'));
  if (Math.abs(phone.left - 4.9 * IN) > 1 || Math.abs(phone.right - 8.0 * IN) > 1) out.push(`phone is off the 4.9-8.0 in column (${(phone.left / IN).toFixed(3)}-${(phone.right / IN).toFixed(3)})`);
  const cta = r(document.querySelector('.cta'));
  if (Math.abs(cta.left - 4.9 * IN) > 1) out.push('CTA text is off the 4.9 in column line');
  for (const el of document.querySelectorAll('h1 span, .standfirst, .free, .points li, .topurl')) {
    const b = r(el);
    if (b.right > phone.left && b.left < phone.right && b.bottom > phone.top && b.top < phone.bottom) out.push(`${name(el)} overlaps the phone`);
  }
  return out;
}

const browser = await chromium.launch();
const tmp = join(tmpdir(), 'ignia-flyer-build');
mkdirSync(tmp, { recursive: true });
const manifest = {};
try {
  for (const lang of Object.keys(COPY).filter((k) => !k.startsWith('_'))) {
    for (const mode of ['print', 'office', 'preview']) {
      const { doc, qr } = html(lang, mode);
      manifest[lang] = { url: COPY[lang].url, qrVersion: qr.version, qrModules: qr.modules, qrModulesWithQuiet: qr.size };
      const file = join(tmp, `${lang}-${mode}.html`);
      writeFileSync(file, doc);
      // 1600 px tall preview: 11 in * 96 css px * dpr = 1600
      const dpr = mode === 'preview' ? 1600 / (11 * 96) : 1;
      const ctx = await browser.newContext({ deviceScaleFactor: dpr, viewport: { width: 1000, height: 1200 } });
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      if (mode === 'preview') {
        const problems = await page.evaluate(layoutProblems);
        await page.locator('.page').screenshot({ path: join(OUT, `ignia-flyer-${lang}-preview.png`) });
        if (problems.length) throw new Error(`${lang}: layout (see the preview PNG)\n  ${problems.join('\n  ')}`);
      } else {
        const name = mode === 'print' ? `ignia-flyer-${lang}-letter-print-bleed.pdf` : `ignia-flyer-${lang}-letter-office.pdf`;
        await page.pdf({ path: join(OUT, name), preferCSSPageSize: true, printBackground: true });
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
writeFileSync(join(OUT, 'qr.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('rendered; verifying…');
execFileSync(python, ['-I', join(HERE, 'verify.py'), OUT], { stdio: 'inherit' });
