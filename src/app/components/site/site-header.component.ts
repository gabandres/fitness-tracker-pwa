import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { stripLangPrefix } from '../../i18n/locale-path';
import { freshStartSeason } from './season';
import { lp, otherLangHref } from './site-links';

type NavKey = 'features' | 'calculator' | 'compare' | 'faq' | 'support';

/**
 * The one header every public page shares: the fresh-start band (in season
 * only, see season.ts), the wordmark, five destinations, the language switch
 * and a single CTA. Under 960 px the destinations fold into a disclosure
 * panel behind a Menu button (Esc closes it and returns focus).
 *
 * Navigation is plain anchors — every page is a full load (no router,
 * ADR-0036) — so a Spanish visitor's links all carry the `/es` prefix.
 */
@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    <ng-container *transloco="let t">
      @if (season(); as s) {
        <div class="s-band" role="region" [attr.aria-label]="t('site.band.label')">
          <div class="s-wrap">
            <p style="margin: 0"><strong>{{ t('site.band.lead', { year: s.year }) }}</strong>&ngsp;<span class="s-band__more">{{ t('site.band.body') }}</span></p>
            <a [href]="link('/calculator')">{{ t('site.band.link') }}</a>
          </div>
        </div>
      }
      <header class="s-header" [class.s-header--scrolled]="scrolled()">
        <div class="s-wrap s-header__in">
          <a [href]="link('/')" class="s-brand" [attr.aria-label]="t('site.nav.home')">
            <img src="/icons/icon-72x72.png" width="28" height="28" alt="" />
            <span>Ignia</span>
          </a>
          <nav class="s-nav" [attr.aria-label]="t('site.nav.label')">
            @for (item of items; track item.key) {
              <a [href]="item.href()" [attr.aria-current]="current() === item.key ? 'page' : null">{{ t('site.nav.' + item.key) }}</a>
            }
          </nav>
          <div class="s-header__end">
            <a class="s-lang" [href]="otherLang()" [attr.hreflang]="otherLangCode()" [attr.lang]="otherLangCode()">{{ t('site.nav.langSwitch') }}</a>
            <a class="s-btn s-btn--primary s-btn--sm" [href]="link('/download')"><span class="s-long">{{ t('site.nav.getApp') }}</span><span class="s-short">{{ t('site.nav.getAppShort') }}</span></a>
            <button #menuBtn type="button" class="s-menu-btn" (click)="toggle()"
              [attr.aria-expanded]="open()" aria-controls="s-menu">
              @if (open()) {
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
              } @else {
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg>
              }
              <span>{{ open() ? t('site.nav.close') : t('site.nav.menu') }}</span>
            </button>
          </div>
        </div>
        @if (open()) {
          <nav id="s-menu" class="s-menu" [attr.aria-label]="t('site.nav.label')">
            <ul>
              @for (item of items; track item.key) {
                <li><a [href]="item.href()" [attr.aria-current]="current() === item.key ? 'page' : null" (click)="close()">{{ t('site.nav.' + item.key) }}</a></li>
              }
              <li><a [href]="otherLang()" [attr.hreflang]="otherLangCode()" [attr.lang]="otherLangCode()">{{ t('site.nav.langSwitch') }}</a></li>
            </ul>
          </nav>
        }
      </header>
    </ng-container>
  `,
})
export class SiteHeaderComponent {
  private readonly i18n = inject(TranslationService);
  private readonly menuBtn = viewChild<ElementRef<HTMLButtonElement>>('menuBtn');

  protected readonly season = signal(freshStartSeason());
  protected readonly open = signal(false);
  protected readonly scrolled = signal(false);

  private readonly path = stripLangPrefix(location.pathname.toLowerCase()).replace(/\/+$/, '') || '/';

  protected link(path: string): string {
    return lp(path, this.i18n.language());
  }

  /** On the landing itself the link keeps the address the page was served at
   *  (`/es` and `/es/` both work), so it scrolls instead of reloading. */
  private section(id: string): string {
    return (this.path === '/' ? location.pathname : this.link('/')) + '#' + id;
  }

  protected readonly items: ReadonlyArray<{ key: NavKey; href: () => string }> = [
    { key: 'features', href: () => this.section('features') },
    { key: 'calculator', href: () => this.link('/calculator') },
    { key: 'compare', href: () => this.section('compare') },
    { key: 'faq', href: () => this.link('/faq') },
    { key: 'support', href: () => this.link('/support') },
  ];

  protected readonly current = computed<NavKey | null>(() => {
    const p = this.path;
    if (p === '/calculator' || p.endsWith('-calculator') || p.startsWith('/macros/')) return 'calculator';
    if (p.startsWith('/vs/')) return 'compare';
    if (p === '/faq') return 'faq';
    return null;
  });

  protected readonly otherLang = computed(() => otherLangHref(location.pathname));
  protected readonly otherLangCode = computed(() => (this.i18n.language() === 'es-PR' ? 'en' : 'es'));

  constructor() {
    const onScroll = () => this.scrolled.set(window.scrollY > 4);
    window.addEventListener('scroll', onScroll, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('scroll', onScroll));
  }

  protected toggle(): void {
    this.open.update((v) => !v);
  }

  protected close(): void {
    this.open.set(false);
  }

  protected onEscape(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.menuBtn()?.nativeElement.focus();
  }
}
