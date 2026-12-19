import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { LucideAngularModule } from 'lucide-angular';
import { TranslationService } from '../../services/translation.service';
import { AnalyticsService } from '../../services/analytics.service';
import { localizedPath, stripLangPrefix } from '../../i18n/locale-path';
import { AppScreenComponent } from '../site/app-screen.component';
import { StoreBadgesComponent } from '../site/store-badges.component';
import {
  GoalDirection,
  CALC_WEIGHT_MIN_LB as WEIGHT_MIN_LB,
  CALC_WEIGHT_MAX_LB as WEIGHT_MAX_LB,
  KCAL_MULTIPLIER,
  computeKcal,
  computeProtein,
} from '@macrolog/core';
import { share } from '../../utils/share';

/**
 * Programmatic SEO landing for `/macros/<goal>/<weight>-lb`. Each URL
 * targets a long-tail query like "macros to lose 180 lb" or
 * "calorie target for 200 lb maintenance". The same heuristic that
 * drives /calculator and onboarding-v2 produces the numbers, so all
 * three surfaces stay in lock-step.
 *
 * Path is parsed from window.location at construction time — these
 * pages don't take inputs, they just render the answer for the
 * weight + goal in the URL. The CTA points to /calculator (refine
 * with their actual weight) and /app (sign-up).
 *
 * SEO checklist for this surface:
 *   - URL pattern is in sitemap.xml (one entry per common
 *     weight × goal combination)
 *   - H1 + canonical + title set per render via TranslationService
 *   - Body copy mentions weight + goal explicitly so on-page-text
 *     ranking matches the URL
 */
@Component({
  selector: 'app-macros-page',
  standalone: true,
  imports: [AppScreenComponent, DecimalPipe, TranslocoDirective, LucideAngularModule, StoreBadgesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <article class="s-wrap">
        @if (parsed(); as p) {
          <nav [attr.aria-label]="t('site.crumbs')">
            <ol class="s-crumbs">
              <li><a [href]="lp('/')">{{ t('site.footer.home') }}</a></li>
              <li><a [href]="lp('/calculator')">{{ t('site.footer.calculator') }}</a></li>
              <li aria-current="page">{{ t('site.goal.' + p.goal) }} · {{ p.weight }} lb</li>
            </ol>
          </nav>
          <header class="s-page-head">
            <p class="s-eyebrow">{{ t('macrosPage.eyebrow') }}</p>
            <h1 class="s-h1">{{ heading() }}</h1>
            <p class="s-lead">{{ subhead() }}</p>
          </header>

          <div class="s-answer">
          <div>
          <dl class="s-readout">
            <div><dt>{{ t('macrosPage.kcalLabel') }}</dt><dd>{{ kcal() | number }}<small>{{ t('calculator.kcalUnit') }}</small></dd></div>
            <div><dt>{{ t('macrosPage.proteinLabel') }}</dt><dd>{{ protein() }}<small>{{ t('calculator.proteinUnit') }}</small></dd></div>
          </dl>
          <div style="display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: center; margin-top: 16px">
            <a class="s-arrow" [href]="lp('/calculator') + '?goal=' + p.goal + '&weight=' + p.weight">{{ t('macrosPage.ctaRefine') }}</a>
            <button type="button" class="s-btn s-btn--secondary s-btn--sm" (click)="onShare()">
              <lucide-icon name="share-2" [size]="16" aria-hidden="true" />
              {{ shareLabel() }}
            </button>
            <p class="s-sr" role="status">{{ justCopied() ? t('macrosPage.shareCopied') : '' }}</p>
          </div>

          @if (kcal() < 1500) {
            <p class="s-caution">{{ t('calculator.lowIntake') }}</p>
          }

          <section class="s-prose" style="margin-top: clamp(32px, 4vw, 44px)" aria-labelledby="macros-how">
            <h2 id="macros-how">{{ t('macrosPage.howTitle') }}</h2>
            <p>{{ explainer() }}</p>
            <p class="s-small">{{ t('macrosPage.disclaimer') }}</p>
          </section>
          </div>

          <aside class="s-cta s-cta--side" [attr.aria-label]="t('macrosPage.ctaTitle')">
            <div>
              <h2 class="s-h3">{{ t('macrosPage.ctaTitle') }}</h2>
              <p>{{ t('macrosPage.ctaBody') }}</p>
            </div>
            <div class="s-cta__actions">
              <app-store-badges (picked)="onSignupClick()" />
            </div>
            <div class="s-cta__shot"><app-screen screen="today-hero" [cropTop]="135" [alt]="t('home.shots.today')" sizes="220px" /></div>
          </aside>
          </div>

          <nav class="s-related" aria-labelledby="related-targets">
            <h2 id="related-targets" class="s-h3">{{ t('macrosPage.relatedTitle') }}</h2>
            <ul class="s-chips">
              @for (link of siblingLinks(); track link.href) {
                <li><a class="s-chip" [href]="lp(link.href)">{{ link.label }}</a></li>
              }
            </ul>
          </nav>
        }
      </article>
    </div>
    </ng-container>
  `,
})
export class MacrosPageComponent {
  private readonly translation = inject(TranslationService);
  private readonly analytics = inject(AnalyticsService);

  protected readonly parsed = signal<{ goal: GoalDirection; weight: number } | null>(
    this.parsePath(),
  );

  protected readonly kcal = computed(() => {
    const p = this.parsed();
    return p ? computeKcal(p.weight, p.goal) : 0;
  });

  protected readonly protein = computed(() => {
    const p = this.parsed();
    return p ? computeProtein(p.weight) : 0;
  });

  protected readonly heading = computed(() => {
    const p = this.parsed();
    if (!p) return '';
    return this.translation.t(`macrosPage.heading.${p.goal}`, { weight: p.weight });
  });

  protected readonly subhead = computed(() => {
    const p = this.parsed();
    if (!p) return '';
    return this.translation.t(`macrosPage.subhead.${p.goal}`, { weight: p.weight });
  });

  protected readonly explainer = computed(() => {
    const p = this.parsed();
    if (!p) return '';
    return this.translation.t(`macrosPage.explainer.${p.goal}`, {
      weight: p.weight,
      // Same thousands separator as the readout above it (en-US grouping; the
      // es-PR copy writes 1,980 too).
      kcal: this.kcal().toLocaleString('en-US'),
      eq: this.kcal() === p.weight * KCAL_MULTIPLIER[p.goal] ? '=' : '≈',
      protein: this.protein(),
    });
  });

  constructor() {
    // Set <title> per parsed weight/goal so each URL has a distinct
    // search-result title, not the static "Ignia" default. The
    // effect reads translation.language() so it re-runs when the user
    // toggles language — without that, switching to es-PR while
    // viewing a /macros page would leave the English title stuck.
    effect(() => {
      this.translation.language();
      const p = this.parsed();
      if (typeof document === 'undefined') return;
      if (!p) return;
      document.title = this.translation.t(`macrosPage.title.${p.goal}`, { weight: p.weight });
    });

    const p = this.parsed();
    if (p) this.analytics.track('macros_page_viewed', { goal: p.goal, weight: p.weight });
  }

  /** Sibling SEO links: same goal at adjacent weights (±20 lb steps,
   *  matching sitemap.xml's enumeration), plus the other two goals at
   *  the current weight. Filters to weights in the valid band so we
   *  never link to a 404. */
  protected readonly siblingLinks = computed(() => {
    const p = this.parsed();
    if (!p) return [];
    const out: { href: string; label: string }[] = [];
    for (const delta of [-20, -10, 10, 20]) {
      const w = p.weight + delta;
      if (w < WEIGHT_MIN_LB || w > WEIGHT_MAX_LB) continue;
      out.push({
        href: `/macros/${p.goal}/${w}-lb`,
        label: this.translation.t(`macrosPage.sibling.${p.goal}`, { weight: w }),
      });
    }
    const goals: GoalDirection[] = ['lose', 'maintain', 'gain'];
    for (const g of goals) {
      if (g === p.goal) continue;
      out.push({
        href: `/macros/${g}/${p.weight}-lb`,
        label: this.translation.t(`macrosPage.sibling.${g}`, { weight: p.weight }),
      });
    }
    return out;
  });

  protected lp(path: string): string {
    return localizedPath(path, this.translation.language());
  }

  protected onSignupClick(): void {
    const p = this.parsed();
    if (!p) return;
    this.analytics.track('macros_cta_signup', { goal: p.goal, weight: p.weight });
  }

  protected readonly justCopied = signal(false);

  protected shareLabel(): string {
    return this.justCopied()
      ? this.translation.t('macrosPage.shareCopied')
      : this.translation.t('macrosPage.share');
  }

  protected async onShare(): Promise<void> {
    const p = this.parsed();
    if (!p) return;
    const url = `https://ignia.fit${this.lp(`/macros/${p.goal}/${p.weight}-lb`)}`;
    const channel = await share({
      title: this.translation.t(`macrosPage.heading.${p.goal}`, { weight: p.weight }),
      text: this.translation.t('macrosPage.shareText', {
        kcal: this.kcal().toLocaleString('en-US'),
        protein: this.protein(),
      }),
      url,
    });
    this.analytics.track('macros_shared', { goal: p.goal, weight: p.weight, channel });
    if (channel === 'clipboard') {
      this.justCopied.set(true);
      setTimeout(() => this.justCopied.set(false), 2000);
    }
  }

  private parsePath(): { goal: GoalDirection; weight: number } | null {
    const m = /^\/macros\/(lose|maintain|gain)\/(\d{2,3})-lb\/?$/.exec(
      stripLangPrefix(window.location.pathname),
    );
    if (!m) return null;
    const weight = parseInt(m[2], 10);
    // Out-of-range weights would emit junk SEO pages (e.g. 10 lb × 11
    // = 110 kcal). Sitemap.xml only enumerates 120-260 lb anyway, so
    // hits outside this band are typo'd direct visits — render empty
    // and let the parent surface fall through to the default branch.
    if (weight < WEIGHT_MIN_LB || weight > WEIGHT_MAX_LB) return null;
    return { goal: m[1] as GoalDirection, weight };
  }
}
