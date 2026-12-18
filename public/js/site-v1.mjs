/**
 * The site header's behaviour on the hand-written pages (download, support,
 * es/*), matching site-header.component.ts. Everything here is an
 * enhancement: the Menu is a <details>, so it opens and closes without it.
 *   - Esc closes the open Menu and returns focus to its button.
 *   - The header gets its bottom rule once the page scrolls.
 *   - The fresh-start band shows 26 Dec – 31 Jan by the visitor's local date
 *     (season.ts), with the year being started.
 *   - The footer's © year is the current year.
 *
 * Cached for a year as immutable (firebase.json): copy to site-v2.mjs to change.
 */
const menu = document.querySelector('.s-menu-d');
if (menu) {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  });
}

const header = document.querySelector('.s-header');
if (header) {
  const onScroll = () => header.classList.toggle('s-header--scrolled', window.scrollY > 4);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

const now = new Date();
const band = document.querySelector('.s-band[data-season]');
if (band) {
  const m = now.getMonth();
  const d = now.getDate();
  const year = m === 11 && d >= 26 ? now.getFullYear() + 1 : m === 0 ? now.getFullYear() : null;
  if (year) {
    for (const el of band.querySelectorAll('[data-year]')) el.textContent = String(year);
    band.hidden = false;
  }
}
for (const el of document.querySelectorAll('.ig-sm [data-year]')) el.textContent = String(now.getFullYear());
