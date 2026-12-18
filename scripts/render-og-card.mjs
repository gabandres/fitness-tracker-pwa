#!/usr/bin/env node
/**
 * Renders scripts/og-card.html to public/og-image.png (English) and
 * public/og-image-es.png (Spanish), 1200×630. Needs Playwright with a
 * Chromium build (not a project dependency: `npx playwright@latest` or a
 * scratch install). Run: node scripts/render-og-card.mjs
 */
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const card = pathToFileURL(resolve(root, 'scripts/og-card.html')).href;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [lang, file] of [['en', 'og-image.png'], ['es', 'og-image-es.png']]) {
  await page.goto(`${card}?lang=${lang}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(root, 'public', file) });
  console.log('wrote public/' + file);
}
process.exit(0);
