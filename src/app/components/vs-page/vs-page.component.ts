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
import { AppScreenComponent } from '../site/app-screen.component';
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
  imports: [TranslocoDirective, AppScreenComponent, StoreBadgesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <article class="s-wrap">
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
            <h1 class="s-h1">{{ t('vs.heading', { name: softName(p.name) }) }}</h1>
            <p class="s-lead">{{ p.tagline }}</p>
          </header>

          <!-- The first screen on a phone has to say how Ignia differs: the
               first three rows Ignia wins, as a few words each (vs-data
               \`highlight\`). The full table stays below. -->
          @if (diffs().length) {
            <section class="vs-diff" aria-labelledby="vs-diff">
              <h2 id="vs-diff" class="vs-diff__title">{{ t('vs.diffTitle', { name: p.name }) }}</h2>
              <ul>
                @for (row of diffs(); track row.feature) {
                  <li>
                    <span class="vs-diff__label">{{ row.feature }}</span>
                    <span class="vs-diff__text">{{ row.highlight ?? row.us }}</span>
                  </li>
                }
              </ul>
            </section>
          }

          <section class="s-card s-card--flat vs-honest" aria-labelledby="vs-honest">
            <h2 id="vs-honest" class="s-h3">{{ t('vs.honestTitle') }}</h2>
            <p class="s-body">{{ p.honestSummary }}</p>
          </section>

          <section style="margin-top: clamp(40px, 6vw, 64px)" aria-labelledby="vs-table">
            <h2 id="vs-table" class="s-h2" style="font-size: clamp(1.5rem, 1.2rem + 1.2vw, 2rem); margin-bottom: 20px">{{ t('vs.tableTitle', { name: p.name }) }}</h2>
            <div class="s-table-wrap">
              <table class="s-table s-table--stack vs-table">
                <thead>
                  <tr>
                    <th scope="col" style="width: 22%">{{ t('vs.colFeature') }}</th>
                    <th scope="col" style="width: 39%">Ignia</th>
                    <th scope="col" style="width: 39%">{{ p.name }}</th>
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
            <p class="s-note vs-sources">{{ t('vs.sourcesLabel') }}:
              @for (s of p.sources; track s.url; let last = $last) {
                <a [href]="s.url" rel="noopener">{{ isEs() ? s.labelEs : s.label }}</a>@if (!last) {<span aria-hidden="true"> · </span>}
              }
            </p>
          </section>

          <aside class="s-cta s-cta--shot" style="margin-top: clamp(40px, 6vw, 64px)" [attr.aria-label]="t('vs.ctaTitle')">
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
            <div class="s-cta__shot"><app-screen screen="trends-maintenance" [alt]="t('home.shots.trends')" sizes="200px" /></div>
          </aside>

          <nav class="s-related" aria-labelledby="other-comparisons">
            <h2 id="other-comparisons" class="s-h3">{{ t('vs.othersTitle') }}</h2>
            <ul class="s-chips">
              @for (other of siblings(); track other.slug) {
                <li><a class="s-chip vs-chip" [href]="lp('/vs/' + other.slug)">{{ t('vs.siblingLink', { name: other.name }) }} <small>{{ other.short }}</small></a></li>
              }
            </ul>
          </nav>
        }
      </article>
    </div>
    </ng-container>
  `,
  styles: [`
    /* Headings never auto-hyphenate here: brand names ("MyFitnessPal") and
       long Spanish words wrap whole. Beats the site-wide hyphens: auto. */
    .s-h1, .s-h2, .s-h3, .vs-diff__title { hyphens: manual; }

    .vs-diff { margin: calc(-1 * clamp(8px, 2vw, 24px)) 0 clamp(28px, 4vw, 40px); }
    .vs-diff__title { margin: 0 0 10px; font-size: var(--s-fs-sm); font-weight: 600; color: var(--s-ink-2); }
    .vs-diff ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
    /* Two differences or three, the row always closes. */
    @media (min-width: 720px) { .vs-diff ul { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; } }
    .vs-honest { display: grid; gap: 10px; }
    .vs-honest .s-body { max-width: 68ch; margin: 0; }
    @media (min-width: 980px) { .vs-honest { grid-template-columns: minmax(0, 1fr) minmax(0, 2.2fr); gap: 40px; } }
    .vs-diff li {
      display: flex; flex-direction: column; gap: 2px; padding: 10px 14px;
      border: 1px solid var(--s-accent-line); border-radius: var(--s-r-md); background: var(--s-accent-soft);
    }
    .vs-diff__label { font-size: var(--s-fs-xs); font-weight: 600; color: var(--s-ink-3); }
    .vs-diff__text { font-weight: 600; color: var(--s-ink); line-height: 1.35; }

    /* Stable columns (22 / 39 / 39 via the header cells), so the grid does
       not jump between comparisons. The stacked phone layout is unaffected. */
    .vs-table { table-layout: fixed; }
    .vs-table th, .vs-table td { overflow-wrap: break-word; }

    .vs-sources a { color: var(--s-ink-2); text-decoration: underline; text-decoration-color: var(--s-line-2); text-underline-offset: 3px; padding-block: 3px; }
    .vs-sources a:hover { color: var(--s-ink); text-decoration-color: var(--s-accent); }

    .vs-chip { flex-wrap: wrap; column-gap: 8px; row-gap: 0; padding-block: 6px; }
  `],
})
export class VsPageComponent {
  private readonly translation = inject(TranslationService);
  private readonly analytics = inject(AnalyticsService);

  protected readonly profile = signal<VsProfile | null>(this.parseSlug());

  protected readonly siblings = computed(() => {
    const p = this.profile();
    if (!p) return [];
    const lang = this.translation.language();
    return VS_PROFILES.filter((o) => o.slug !== p.slug).map((o) => localizeVs(o, lang));
  });

  protected readonly isEs = computed(() => this.translation.language().startsWith('es'));

  /** The first three rows Ignia wins: the "how it differs" strip. */
  protected readonly diffs = computed(() =>
    (this.view()?.rows ?? []).filter((r) => r.winner === 'us').slice(0, 3));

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

  /** Soft hyphens inside the long one-word names: at 200 % text on a phone the
   *  H1 breaks as "MyFitness-/Pal" instead of mid-syllable. */
  protected softName(name: string): string {
    return name.replace(/([a-z]{4,})([A-Z])/g, '$1\u00AD$2').replace('Cronometer', 'Crono\u00ADmeter');
  }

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
