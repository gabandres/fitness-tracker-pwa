import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { AnalyticsService } from '../../services/analytics.service';
import { localizedPath, stripLangPrefix } from '../../i18n/locale-path';
import { APP_STORE_CPP } from '../../utils/app-store';
import { StoreBadgesComponent } from '../site/store-badges.component';
import { VS_PROFILES, VsProfile, localizeVs, vsProfileFor } from './vs-data';

/**
 * Comparison landing at /vs/<slug>. Targets comparison-intent search
 * traffic ("Ignia vs MyFitnessPal", "MFP alternatives", etc.) —
 * the highest-converting top-of-funnel category for SaaS because the
 * visitor has already decided they want a tool and is shopping. Pages
 * are intentionally honest — Google's helpful-content signals down-
 * rank one-sided puff and visitors bounce off it.
 *
 * Each row in the comparison table calls out a winner; the matching
 * Article + ItemList JSON-LD at scripts/prerender-seo.mjs makes the
 * structured comparison eligible for rich snippets.
 */
@Component({
  selector: 'app-vs-page',
  standalone: true,
  imports: [TranslocoDirective, StoreBadgesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <article class="s-wrap" style="max-width: calc(960px + 2 * var(--s-gutter))">
        @if (view(); as p) {
          <nav [attr.aria-label]="t('site.crumbs')">
            <ol class="s-crumbs">
              <li><a [href]="lp('/')">{{ t('site.footer.home') }}</a></li>
              <li><a [href]="lp('/') + '#compare'">{{ t('site.footer.compare') }}</a></li>
              <li aria-current="page">Ignia vs {{ p.name }}</li>
            </ol>
          </nav>
          <header class="s-page-head" style="max-width: 760px">
            <p class="s-eyebrow">{{ t('vs.eyebrow') }}</p>
            <h1 class="s-h1">{{ t('vs.heading', { name: p.name }) }}</h1>
            <p class="s-lead">{{ p.tagline }}</p>
          </header>

          <section class="s-card s-card--flat" style="max-width: 760px" aria-labelledby="vs-honest">
            <h2 id="vs-honest" class="s-h3">{{ t('vs.honestTitle') }}</h2>
            <p class="s-body" style="margin-top: 10px">{{ p.honestSummary }}</p>
          </section>

          <section style="margin-top: clamp(40px, 6vw, 64px)" aria-labelledby="vs-table">
            <h2 id="vs-table" class="s-h2" style="font-size: clamp(1.5rem, 1.2rem + 1.2vw, 2rem); margin-bottom: 20px">{{ t('vs.tableTitle', { name: p.name }) }}</h2>
            <div class="s-table-wrap">
              <table class="s-table s-table--stack">
                <thead>
                  <tr>
                    <th scope="col" style="width: 22%">{{ t('vs.colFeature') }}</th>
                    <th scope="col">Ignia</th>
                    <th scope="col">{{ p.name }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of p.rows; track row.feature) {
                    <tr>
                      <th scope="row">{{ row.feature }}</th>
                      <td data-label="Ignia" [class.s-us]="row.winner === 'us'">
                        {{ row.us }}
                        @if (row.winner === 'us') { <br /><span class="s-win">{{ t('vs.winsHere', { name: 'Ignia' }) }}</span> }
                      </td>
                      <td [attr.data-label]="p.name" [class.s-us]="row.winner === 'them'">
                        {{ row.them }}
                        @if (row.winner === 'them') { <br /><span class="s-win">{{ t('vs.winsHere', { name: p.name }) }}</span> }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="s-note">{{ t('vs.sourceNote') }}</p>
          </section>

          <aside class="s-cta" style="margin-top: clamp(40px, 6vw, 64px)" [attr.aria-label]="t('vs.ctaTitle')">
            <div>
              <h2 class="s-h3">{{ t('vs.ctaTitle') }}</h2>
              <p>{{ t('vs.ctaBody') }}</p>
              <a class="s-arrow" [href]="lp('/calculator')" (click)="trackCtaClick('calculator')">{{ t('vs.ctaCalculator') }}</a>
            </div>
            <div class="s-cta__actions">
              <!-- Comparison traffic is the highest-intent on the site, so the
                   App Store badge goes to the Switchers custom product page. -->
              <app-store-badges [appStoreUrl]="APP_STORE_URL" (picked)="trackCtaClick($event)" />
            </div>
          </aside>

          <nav class="s-related" aria-labelledby="other-comparisons">
            <h2 id="other-comparisons" class="s-h3">{{ t('vs.othersTitle') }}</h2>
            <ul class="s-chips">
              @for (other of siblings(); track other.slug) {
                <li><a class="s-chip" [href]="lp('/vs/' + other.slug)">{{ t('vs.siblingLink', { name: other.name }) }}</a></li>
              }
            </ul>
          </nav>
        }
      </article>
    </div>
    </ng-container>
  `,
})
export class VsPageComponent {
  private readonly translation = inject(TranslationService);
  private readonly analytics = inject(AnalyticsService);

  protected readonly profile = signal<VsProfile | null>(this.parseSlug());

  protected readonly siblings = computed(() => {
    const p = this.profile();
    if (!p) return [];
    return VS_PROFILES.filter((o) => o.slug !== p.slug);
  });

  constructor() {
    effect(() => {
      this.translation.language();
      const p = this.profile();
      if (typeof document === 'undefined') return;
      if (!p) return;
      document.title = this.translation.t('vs.pageTitle', { name: p.name });
    });
    const p = this.profile();
    if (p) this.analytics.track('vs_page_viewed', { competitor: p.slug });
  }

  /**
   * The Switchers Custom Product Page, not the plain listing. Everyone who
   * reaches a `/vs/*` page is comparing Ignia against something they already
   * use, so the store page they land on leads with the adaptive target and
   * the fact that it is free — the two things the comparison is about.
   * Falls back to the default listing until Apple approves the page.
   */
  protected readonly APP_STORE_URL = APP_STORE_CPP.switchers;

  /** The profile in the page's language (vs-data.ts carries an `es` copy). */
  protected readonly view = computed(() => {
    const p = this.profile();
    return p ? localizeVs(p, this.translation.language()) : null;
  });

  protected lp(path: string): string {
    return localizedPath(path, this.translation.language());
  }

  protected trackCtaClick(target: 'calculator' | 'signup' | 'appstore' | 'play'): void {
    const p = this.profile();
    if (!p) return;
    this.analytics.track('vs_cta_click', { competitor: p.slug, target });
  }

  private parseSlug(): VsProfile | null {
    const m = /^\/vs\/([a-z0-9-]+)\/?$/.exec(stripLangPrefix(window.location.pathname));
    if (!m) return null;
    return vsProfileFor(m[1]);
  }
}
