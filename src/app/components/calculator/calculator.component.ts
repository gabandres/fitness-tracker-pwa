import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { AnalyticsService } from '../../services/analytics.service';
import { stripLangPrefix } from '../../i18n/locale-path';
import { StoreBadgesComponent } from '../site/store-badges.component';
import { localizedPath } from '../../i18n/locale-path';
import {
  GoalDirection,
  CALC_WEIGHT_MIN_LB as WEIGHT_MIN_LB,
  CALC_WEIGHT_MAX_LB as WEIGHT_MAX_LB,
  KCAL_MULTIPLIER,
  computeKcal,
  computeProtein,
} from '@macrolog/core';
import { CALC_VARIANTS, type CalcVariantKey } from '../../seo/seo-routes';
import { share } from '../../utils/share';
import { LucideAngularModule } from 'lucide-angular';

// ─── Programmatic SEO variants ──────────────────────────────────
//
// Same calculator logic, different URL slugs + meta + intro copy. Each
// variant targets a specific search intent ("tdee calculator women",
// "cutting calculator", etc.) and prefills `goal` so the result block
// matches the searcher's expectation.
//
// The slug → variant + goal mapping is NOT restated here: it is read off
// `CALC_VARIANTS` in src/app/seo/seo-routes.ts, the same table app.ts routes
// from and prerender-seo.mjs generates from. Adding a variant is one row
// there plus its `calcVariants.<key>` i18n keys in both locales.
//
// The `Record<…, { goal: GoalDirection }>` annotation below is load-bearing,
// not decoration: the manifest declares its own `MacroGoal` because a file
// importable by plain Node cannot resolve the `@macrolog/core` path alias,
// and this assignment is what ties the two unions together at compile time.

// Re-exported so the variant union keeps its historical import site.
export type { CalcVariantKey } from '../../seo/seo-routes';

const VARIANT_PATHS: Record<string, { variant: CalcVariantKey; goal: GoalDirection }> = {
  // `/calculator` is the canonical page, not a variant — it draws its title
  // from `calculator.pageTitle` and carries its own sitemap priority, so the
  // manifest leaves it out and it is named here.
  '/calculator': { variant: 'default', goal: 'maintain' },
  ...Object.fromEntries(
    CALC_VARIANTS.map((v) => [`/${v.slug}`, { variant: v.key, goal: v.goal }] as const),
  ),
};

function currentPath(): string {
  if (typeof window === 'undefined') return '/calculator';
  // Locale prefix off first — `/es/calculator` is this page in Spanish,
  // not an unknown path that should fall back to the default variant.
  const path = stripLangPrefix(window.location.pathname.toLowerCase());
  return path.replace(/\/$/, '') || '/calculator';
}

function detectVariant(): CalcVariantKey {
  return VARIANT_PATHS[currentPath()]?.variant ?? 'default';
}

function inRange(lb: number): boolean {
  return Number.isFinite(lb) && lb >= WEIGHT_MIN_LB && lb <= WEIGHT_MAX_LB;
}

/** `?weight=180&goal=lose`, as the /macros pages link here ("Refine for my
 *  weight"): the fields start where the visitor left off. Bad values are ignored. */
function queryPrefill(): { weight: string; goal: GoalDirection | null } {
  const q = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const weight = Number(q.get('weight'));
  const goal = q.get('goal');
  return {
    weight: inRange(weight) ? String(weight) : '',
    goal: goal === 'lose' || goal === 'maintain' || goal === 'gain' ? goal : null,
  };
}

function detectGoalFromPath(): GoalDirection {
  return queryPrefill().goal ?? VARIANT_PATHS[currentPath()]?.goal ?? 'maintain';
}

/**
 * Public, unauthenticated macro calculator at /calculator. The same
 * heuristic the mobile app seeds onboarding with (weight × {11/14/17}
 * kcal, 1.6 g protein per kg — `@macrolog/core` macro-heuristic.ts) —
 * rendered without sign-in so organic search visitors get value before
 * deciding to install. The CTA points at the app stores (the web logging
 * app is retired, ADR-0036).
 *
 * SEO: this is the primary lead-magnet page, sat alongside the
 * programmatic /macros/:goal/:weight pages. The route is in
 * sitemap.xml and the H1 / description / canonical are wired
 * server-side via index.html defaults — Google's crawler executes JS
 * and picks up the title via setTitleKey on mount.
 */
@Component({
  selector: 'app-calculator',
  standalone: true,
  imports: [DecimalPipe, FormsModule, LucideAngularModule, TranslocoDirective, StoreBadgesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <div class="s-wrap">
        <div class="s-calc" [class.s-calc--done]="showResult()">
          <div class="s-calc__main">
            <header class="s-page-head">
              <p class="s-eyebrow">{{ t(variantEyebrowKey()) }}</p>
              <h1 class="s-h1">{{ t(variantH1Key()) }}</h1>
              <p class="s-lead">{{ t(variantBodyKey()) }}</p>
            </header>

            <form (submit)="onSubmit($event)" class="s-form" novalidate>
              @if (weightError(); as err) {
                <div class="s-error-summary" role="alert" tabindex="-1" #summary>
                  <h2>{{ t('calculator.errorSummary') }}</h2>
                  <a href="#calc-weight" (click)="focusWeight($event)">{{ err }}</a>
                </div>
              }
              <div class="s-field">
                <label for="calc-weight">{{ t('calculator.weightLabel') }}</label>
                <span id="calc-weight-hint" class="s-hint">{{ t('calculator.weightHint', { min: WEIGHT_MIN_LB, max: WEIGHT_MAX_LB }) }}</span>
                <div class="s-input-row">
                  <input id="calc-weight" name="weight" type="number" inputmode="decimal"
                    [min]="WEIGHT_MIN_LB" [max]="WEIGHT_MAX_LB" step="1" autocomplete="off"
                    [ngModel]="weightInput()" (ngModelChange)="onWeightInput($event)" (blur)="onWeightBlur()"
                    class="s-input"
                    [attr.aria-invalid]="weightError() ? 'true' : null"
                    [attr.aria-describedby]="weightError() ? 'calc-weight-hint calc-weight-err' : 'calc-weight-hint'" />
                  <span class="s-unit">{{ t('calculator.lbs') }}</span>
                </div>
                @if (weightError(); as err) {
                  <p id="calc-weight-err" class="s-error">{{ err }}</p>
                }
              </div>

              <div class="s-field">
                <fieldset>
                  <legend>{{ t(variantKey() === 'protein' ? 'calculator.goalLabelProtein' : 'calculator.goalLabel') }}</legend>
                  @if (variantKey() === 'protein') {
                    <span class="s-hint">{{ t('calculator.goalHintProtein') }}</span>
                  }
                  <div class="s-segment">
                    @for (opt of goalOptions; track opt.value) {
                      <label>
                        <input type="radio" name="goal" [value]="opt.value" [checked]="goal() === opt.value" (change)="goal.set(opt.value)" />
                        <span>{{ t(opt.labelKey) }}</span>
                      </label>
                    }
                  </div>
                </fieldset>
              </div>

              <div><button type="submit" class="s-btn s-btn--primary">{{ t('calculator.calculate') }}</button></div>
            </form>
          </div>

          <section class="s-calc__result" id="calc-result" aria-labelledby="calc-result-title">
            <div class="s-calc__bar">
              <div>
                <h2 id="calc-result-title" class="s-h3">{{ t('calculator.resultTitle') }}</h2>
                @if (showResult()) {
                  <p class="s-small" style="margin-top: 4px">{{ t('calculator.resultFor', { weight: weight(), goal: t('site.goal.' + goal()) }) }}</p>
                }
              </div>
              @if (showResult()) {
                <button type="button" class="s-btn s-btn--secondary s-btn--sm" (click)="onShare()">
                  <lucide-icon name="share-2" [size]="16" aria-hidden="true" />
                  {{ shareLabel() }}
                </button>
              }
            </div>
            <!-- One short sentence is announced on Calculate, not the whole card. -->
            <p class="s-sr" aria-live="polite">{{ showResult() ? t('calculator.resultAnnounce', { weight: weight(), goal: t('site.goal.' + goal()), kcal: (kcal() | number), protein: protein() }) : '' }}</p>
            @if (showResult()) {
              <dl class="s-readout" [class.s-readout--swap]="variantKey() === 'protein'" style="margin-top: 18px">
                <div><dt>{{ t('calculator.kcalLabel') }}</dt><dd>{{ kcal() | number }}<small>{{ t('calculator.kcalUnit') }}</small></dd></div>
                <div><dt>{{ t('calculator.proteinLabel') }}</dt><dd>{{ protein() }}<small>{{ t('calculator.proteinUnit') }}</small></dd></div>
              </dl>
              <p class="s-small" style="margin-top: 14px">{{ t('calculator.resultMath', { weight: weight(), factor: factor(), kcal: (kcal() | number), protein: protein() }) }}</p>
              @if (kcal() < 1500) {
                <p class="s-caution">{{ t('calculator.lowIntake') }}</p>
              }
              <div class="s-card s-card--accent s-calc__next">
                <h3 class="s-h3">{{ t('calculator.ctaTitle') }}</h3>
                <p class="s-body">{{ t('calculator.ctaBody') }}</p>
                <app-store-badges style="margin-top: 14px" (picked)="trackStore($event)" />
              </div>
              <p class="s-sr" role="status">{{ justCopied() ? t('calculator.shareCopied') : '' }}</p>
            } @else {
              <div class="s-calc__empty">
                <p>{{ t('calculator.emptyResult') }}</p>
              </div>
            }
          </section>

          <section class="s-related s-calc__how" aria-labelledby="calc-how">
            <h2 id="calc-how" class="s-h3">{{ t('calculator.howTitle') }}</h2>
            <div class="s-prose" style="margin-top: 12px">
              <ul>
                <li>{{ t('calculator.howBullet1') }}</li>
                <li>{{ t('calculator.howBullet2') }}</li>
                <li>{{ t('calculator.howBullet3') }}</li>
              </ul>
            </div>
            <div class="s-calc__foot">
              <p class="s-small">{{ t('calculator.disclaimer') }}</p>
              <a class="s-arrow" [href]="lp('/faq')">{{ t('calculator.faqLink') }}</a>
            </div>
          </section>
        </div>

      </div>
    </div>
    </ng-container>
  `,
})
export class CalculatorComponent {
  private readonly translation = inject(TranslationService);
  private readonly analytics = inject(AnalyticsService);
  /** Latch so reload + repeat-tap doesn't double-count the same intent.
   *  Cleared per page load only; users who genuinely close + reopen the
   *  tab will get re-counted, which is what the funnel cares about. */
  private calculatedTracked = false;

  protected readonly WEIGHT_MIN_LB = WEIGHT_MIN_LB;
  protected readonly WEIGHT_MAX_LB = WEIGHT_MAX_LB;

  protected readonly weightInput = signal<string>(queryPrefill().weight);
  protected readonly goal = signal<GoalDirection>(detectGoalFromPath());
  protected readonly variantKey = signal<CalcVariantKey>(detectVariant());
  protected readonly weightError = signal<string | null>(null);
  protected readonly weight = signal<number | null>(null);

  protected readonly goalOptions: { value: GoalDirection; labelKey: string }[] = [
    { value: 'lose', labelKey: 'calculator.goalLose' },
    { value: 'maintain', labelKey: 'calculator.goalMaintain' },
    { value: 'gain', labelKey: 'calculator.goalGain' },
  ];

  protected readonly showResult = computed(() => this.weight() != null);

  protected readonly kcal = computed(() => {
    const w = this.weight();
    return w != null ? computeKcal(w, this.goal()) : 0;
  });

  protected readonly protein = computed(() => {
    const w = this.weight();
    return w != null ? computeProtein(w) : 0;
  });

  /** The multiplier behind the calorie figure, shown under it. */
  protected readonly factor = computed(() => KCAL_MULTIPLIER[this.goal()]);

  constructor() {
    const v = this.variantKey();
    this.translation.setTitleKey(v === 'default' ? 'calculator.pageTitle' : `calcVariants.${v}.title`);
  }

  protected variantBodyKey(): string {
    const v = this.variantKey();
    return v === 'default' ? 'calculator.intro' : `calcVariants.${v}.body`;
  }

  protected variantH1Key(): string {
    const v = this.variantKey();
    return v === 'default' ? 'calculator.title' : `calcVariants.${v}.heading`;
  }

  protected variantEyebrowKey(): string {
    const v = this.variantKey();
    return v === 'default' ? 'calculator.eyebrow' : `calcVariants.${v}.eyebrow`;
  }

  /** Once a result is on screen it follows both fields: the goal already
   *  re-computed on change, the weight now does too. A half-typed weight
   *  leaves the last result until the field loses focus (onWeightBlur). */
  protected onWeightInput(value: string): void {
    this.weightInput.set(value);
    if (!this.showResult() && !this.weightError()) return;
    const raw = parseFloat(value);
    if (!inRange(raw)) return;
    this.weightError.set(null);
    this.weight.set(raw);
  }

  /** Leaving the field on an out-of-range weight says so and drops the old
   *  result, so the field and the card never disagree. */
  protected onWeightBlur(): void {
    if (!this.showResult() || inRange(parseFloat(this.weightInput()))) return;
    this.rejectWeight();
  }

  private rejectWeight(): void {
    this.weightError.set(
      this.translation.t('calculator.weightOutOfRange', { min: WEIGHT_MIN_LB, max: WEIGHT_MAX_LB }),
    );
    this.weight.set(null);
  }

  protected onSubmit(e: Event): void {
    e.preventDefault();
    const raw = parseFloat(this.weightInput());
    if (!inRange(raw)) {
      this.rejectWeight();
      // Move focus to the summary so the error is announced and visible.
      queueMicrotask(() => setTimeout(() => (document.querySelector('.s-error-summary') as HTMLElement | null)?.focus()));
      return;
    }
    this.weightError.set(null);
    this.weight.set(raw);
    // On a phone the result renders below the form, off-screen: bring it
    // into view (the header offset comes from scroll-padding-top).
    setTimeout(() => {
      const el = document.getElementById('calc-result');
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.6) {
        const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
      }
    });
    if (!this.calculatedTracked) {
      this.calculatedTracked = true;
      this.analytics.track('calculator_calculated', { goal: this.goal() });
    }
  }

  /** Store clicks keep their two funnel events (`calculator_cta_appstore`,
   *  `calculator_cta_play`). */
  protected trackStore(store: 'appstore' | 'play'): void {
    this.analytics.track(store === 'appstore' ? 'calculator_cta_appstore' : 'calculator_cta_play', { goal: this.goal() });
  }

  protected lp(path: string): string {
    return localizedPath(path, this.translation.language());
  }

  /** The error summary's link moves focus to the field it names. */
  protected focusWeight(e: Event): void {
    e.preventDefault();
    document.getElementById('calc-weight')?.focus();
  }

  /** Brief "Copied!" flash on the share button when the clipboard
   *  fallback fires; the native share sheet doesn't need this — the
   *  OS UI is its own confirmation. */
  protected readonly justCopied = signal(false);

  protected shareLabel(): string {
    return this.justCopied()
      ? this.translation.t('calculator.shareCopied')
      : this.translation.t('calculator.share');
  }

  protected async onShare(): Promise<void> {
    const w = this.weight();
    if (w == null) return;
    const goal = this.goal();
    // Share the exact /macros page that mirrors this calculation —
    // recipient sees a real landing page (with their friend's numbers),
    // not a generic /calculator they'd have to re-enter inputs into.
    // The /macros routes take whole pounds; keep the visitor's language.
    const url = `https://ignia.fit${this.lp(`/macros/${goal}/${Math.round(w)}-lb`)}`;
    const channel = await share({
      title: this.translation.t('calculator.shareTitle'),
      text: this.translation.t('calculator.shareText', {
        kcal: this.kcal(),
        protein: this.protein(),
      }),
      url,
    });
    this.analytics.track('calculator_shared', { goal, channel });
    if (channel === 'clipboard') {
      this.justCopied.set(true);
      setTimeout(() => this.justCopied.set(false), 2000);
    }
  }
}
