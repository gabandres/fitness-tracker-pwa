import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';

/** One section of a legal page: `body` is authored HTML from the repo's own
 *  i18n bundles (never user input), rendered through `[innerHTML]`. */
export interface LegalSection {
  id: string;
  heading: string;
  body: string;
}

/**
 * `/privacy` and `/terms`: a table of contents and the sections listed under
 * `<page>.sections` in the i18n bundles. The same list is what
 * `scripts/prerender-seo.mjs` writes into each page's no-JS fallback, so the
 * app and the crawler always carry the same sections.
 *
 * Rewritten 2026-12-18 from the data inventory in `docs/legal-inventory.md`:
 * the website has no sign-in for users (ADR-0036), so the page explains how to
 * export and delete in the app and by email, and carries no web controls.
 * `/privacy#delete` (section id `delete`) is the delete-account anchor.
 */
@Component({
  selector: 'app-legal-page',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page"><div class="s-wrap">
      @if (showAuthoritativeBanner()) {
        <p class="s-card s-card--flat s-small" style="margin-bottom: 32px; padding: 14px 18px">{{ t('legal.authoritativeBanner') }}</p>
      }
      <header class="s-page-head">
        <h1 class="s-h1">{{ t(page() + '.titleLead') }} {{ t(page() + '.titleEm') }}</h1>
        <p class="s-meta">{{ t(page() + '.lastUpdated') }}</p>
      </header>
      <div class="s-legal">
        <nav class="s-toc" [attr.aria-label]="t('site.toc')">
          <!-- Open beside the text on wide screens; on phones closed, so the
               first screen is the policy and not its contents list. -->
          <details [open]="wide">
            <summary>{{ t('site.toc') }}</summary>
            <ol>
              @for (s of sections(); track s.id) {
                <li><a [href]="path + '#' + s.id" [attr.aria-current]="here() === s.id ? 'location' : null">{{ $index + 1 }}. {{ s.heading }}</a></li>
              }
            </ol>
          </details>
        </nav>
        <div class="s-prose">
          @for (s of sections(); track s.id) {
            <h2 [id]="s.id">{{ $index + 1 }}. {{ s.heading }}</h2>
            <div [innerHTML]="s.body"></div>
          }
        </div>
      </div>
    </div></div>
    </ng-container>
  `,
})
export class LegalPageComponent {
  readonly page = input.required<'privacy' | 'terms'>();
  private readonly translation = inject(TranslationService);

  protected readonly path = location.pathname;
  protected readonly wide = window.matchMedia('(min-width: 1080px)').matches;
  /** The section being read, marked in the contents list. */
  protected readonly here = signal<string | null>(null);

  constructor() {
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      // `/privacy#delete` (the account-deletion link the stores carry): the
      // browser looked for it before the sections rendered.
      const target = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
      target?.scrollIntoView({ behavior: 'instant', block: 'start' });
      if (!this.wide) return;
      const heads = [...document.querySelectorAll<HTMLElement>('.s-legal .s-prose > h2')];
      const mark = () => {
        // The last sections are shorter than a screen and never reach the top:
        // at the end of the page the one the visitor asked for is marked, else the last.
        const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        const asked = heads.find((h) => '#' + h.id === location.hash);
        const seen = (h?: HTMLElement) => !!h && h.getBoundingClientRect().top < window.innerHeight && h.getBoundingClientRect().top > 0;
        const top = heads.filter((h) => h.getBoundingClientRect().top < 140).at(-1);
        this.here.set((end ? (seen(asked) ? asked : heads.filter(seen).at(-1)) : top)?.id ?? null);
      };
      mark();
      window.addEventListener('scroll', mark, { passive: true });
      window.addEventListener('hashchange', mark);
      destroyed.onDestroy(() => {
        window.removeEventListener('scroll', mark);
        window.removeEventListener('hashchange', mark);
      });
    });
  }

  protected readonly sections = computed(() => {
    this.translation.language();
    const raw = this.translation.tObject<LegalSection[]>(`${this.page()}.sections`);
    if (!Array.isArray(raw)) return [];
    // index.html has `<base href="/">`, so a bare "#id" would open the landing:
    // the page's own path goes in front of every in-page link.
    return raw.map((s) => ({ ...s, body: s.body.replaceAll('href="#', `href="${this.path}#`) }));
  });

  protected readonly showAuthoritativeBanner = computed(
    () => this.translation.language() === 'es-PR',
  );
}
