import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TranslationService } from '../../services/translation.service';
import { localizedPath } from '../../i18n/locale-path';
import { AppScreenComponent } from '../site/app-screen.component';
import { hasScreen, type ScreenId } from '../site/screens';
import { StoreBadgesComponent } from '../site/store-badges.component';
import { VS_LINKS } from '../site/site-links';

/**
 * Public landing at `/` and `/es/` — rebuilt in the 2026-12 revamp
 * (docs/ux/web-revamp-direction.md § Landing page). Top to bottom:
 *
 *   1. Hero — the claim, both stores, the calculator as the soft CTA, two
 *      real captures in device frames. In the fresh-start window the shared
 *      band names the new year (season.ts), not the hero; the headline is evergreen.
 *   2. Fact strip — four checkable facts, no invented numbers.
 *   3. Measured maintenance — the ADR-0024 story in three steps.
 *   4. Everything included — the bento of free features.
 *   5. Free where others charge — the paywall table from the competitive
 *      scan (addendum 2026-11-19), with its source date.
 *   6. Private by design.
 *   7. Start from a number — calculator, quick targets, comparisons.
 *   8. Closing CTA.
 *
 * Reads one Firestore doc (`public/stats`) for the sign-up count, shown only
 * at 100 or more. The shared header and footer come from app.ts.
 */
@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [TranslocoDirective, AppScreenComponent, StoreBadgesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">

    <!-- 1. Hero -->
    <section class="s-hero" aria-labelledby="hero-title">
      <div class="s-wrap s-hero__grid">
        <div>
          <p class="s-pill">
            <b>{{ t('home.hero.badge') }}</b>
            {{ t('home.hero.platforms') }}
          </p>
          <h1 id="hero-title" class="s-display">
            {{ t('home.hero.titleLead') }} <em>{{ t('home.hero.titleEm') }}</em>
          </h1>
          <p class="s-lead">{{ t('home.hero.sub') }}</p>
          <div class="s-hero__cta">
            <app-store-badges [eager]="true" />
            <a class="s-arrow" [href]="lp('/calculator')">{{ t('home.hero.ctaCalc') }}</a>
          </div>
          <!-- Arrives after a database read: the line keeps its room from the first paint, so nothing moves. -->
          <p class="s-hero__proof">@if (signups(); as n) {<span>{{ t('home.hero.proof', { n }) }}</span>}</p>
        </div>
        <div class="s-hero__visual">
          <div class="s-hero__glow" aria-hidden="true"></div>
          <div class="s-hero__phones">
            <app-screen class="s-device--back" [screen]="heroBack()" [alt]="t(heroBack() === 'train-session' ? 'home.shots.trainSession' : 'home.shots.week')" sizes="(max-width: 979px) 45vw, 220px" />
            <app-screen class="s-device--front" screen="today-hero" [cropTop]="135" [alt]="t('home.shots.today')" [priority]="true" sizes="(max-width: 979px) 52vw, 250px" />
          </div>
        </div>
      </div>
    </section>

    <!-- 2. Facts -->
    <section class="s-wrap" [attr.aria-label]="t('home.facts.label')">
      <dl class="s-facts">
        @for (f of facts; track f) {
          <div class="s-fact">
            <dt>{{ t('home.facts.' + f + 'Value') }}</dt>
            <dd>{{ t('home.facts.' + f) }}</dd>
          </div>
        }
      </dl>
    </section>

    <!-- 3. Measured maintenance -->
    <section id="features" class="s-sec" aria-labelledby="measured-title">
      <div class="s-wrap s-split s-reveal">
        <div>
          <p class="s-eyebrow">{{ t('home.measured.eyebrow') }}</p>
          <h2 id="measured-title" class="s-h2">{{ t('home.measured.title') }}</h2>
          <p class="s-lead" style="margin-top: 20px">{{ t('home.measured.lead') }}</p>
          <ol class="s-steps">
            @for (s of steps; track s) {
              <li>
                <div>
                  <h3>{{ t('home.measured.' + s + 'Title') }}</h3>
                  <p>{{ t('home.measured.' + s + 'Body') }}</p>
                </div>
              </li>
            }
          </ol>
          <p class="s-note">{{ t('home.measured.note') }}</p>
        </div>
        <div class="s-split__visual">
          <div class="s-hero__glow" aria-hidden="true"></div>
          <app-screen screen="trends-maintenance" [alt]="t('home.shots.trends')" sizes="(max-width: 600px) 70vw, 300px" />
        </div>
      </div>
    </section>

    <!-- 4. Everything included -->
    <section class="s-sec s-sec--alt" aria-labelledby="included-title">
      <div class="s-wrap">
        <div class="s-section-head s-reveal">
          <p class="s-eyebrow">{{ t('home.included.eyebrow') }}</p>
          <h2 id="included-title" class="s-h2">{{ t('home.included.title') }}</h2>
          <p class="s-lead">{{ t('home.included.lead') }}</p>
        </div>
        <ul class="s-bento s-reveal" role="list" style="list-style: none; margin: 0; padding: 0">
          @for (f of tiles(); track f.k) {
            <li class="s-tile" [class.s-tile--wide]="f.wide" [class.s-tile--tall]="f.shot" [class.s-tile--fill]="$last && odd()">
              <span class="s-tile__icon" aria-hidden="true" [innerHTML]="icons[f.icon]"></span>
              <h3>{{ t('home.included.' + f.k + 'Title') }}</h3>
              <p>{{ t('home.included.' + f.k + 'Body') }}</p>
              @if (f.shot) {
                <div class="s-tile__shot">
                  <app-screen [screen]="f.shot" [alt]="t('home.shots.' + f.alt)" sizes="230px" />
                </div>
              }
            </li>
          }
        </ul>
      </div>
    </section>

    <!-- 5. Free where others charge -->
    <section class="s-sec" aria-labelledby="wedge-title">
      <div class="s-wrap">
        <div class="s-section-head s-reveal">
          <p class="s-eyebrow">{{ t('home.wedge.eyebrow') }}</p>
          <h2 id="wedge-title" class="s-h2">{{ t('home.wedge.title') }}</h2>
          <p class="s-lead">{{ t('home.wedge.lead') }}</p>
        </div>
        <div class="s-table-wrap s-reveal">
          <table class="s-table s-table--stack">
            <caption class="s-sr">{{ t('home.wedge.caption') }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ t('home.wedge.colFeature') }}</th>
                <th scope="col">{{ t('home.wedge.colPaid') }}</th>
                <th scope="col" class="s-us">Ignia</th>
              </tr>
            </thead>
            <tbody>
              @for (r of wedgeRows; track r) {
                <tr>
                  <th scope="row">{{ t('home.wedge.' + r + 'Feature') }}</th>
                  <td [attr.data-label]="t('home.wedge.colPaid')">{{ t('home.wedge.' + r + 'Paid') }}</td>
                  <td class="s-us" data-label="Ignia"><span class="s-yes">{{ t('home.wedge.' + r + 'Us') }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <p class="s-note">{{ t('home.wedge.source') }}</p>
      </div>
    </section>

    <!-- 6. Privacy -->
    <section class="s-wrap" aria-labelledby="pledge-title">
      <div class="s-pledge s-reveal">
        <p class="s-eyebrow">{{ t('home.pledge.eyebrow') }}</p>
        <h2 id="pledge-title" class="s-h2">{{ t('home.pledge.titleLead') }} <em>{{ t('home.pledge.titleEm') }}</em></h2>
        <ul class="s-pledge__list">
          @for (p of pledges; track p) {
            <li>{{ t('home.pledge.' + p) }}</li>
          }
        </ul>
        <p class="s-pledge__links">
          <a class="s-arrow" [href]="lp('/privacy')">{{ t('home.pledge.privacyLink') }}</a>
          <a class="s-arrow" [href]="lp('/terms')">{{ t('home.pledge.termsLink') }}</a>
        </p>
      </div>
    </section>

    <!-- 7. Start from a number -->
    <section id="start" class="s-sec" aria-labelledby="start-title">
      <div class="s-wrap">
        <div class="s-section-head s-reveal">
          <p class="s-eyebrow">{{ t('home.start.eyebrow') }}</p>
          <h2 id="start-title" class="s-h2">{{ t('home.start.title') }}</h2>
        </div>
        <div class="s-start s-reveal">
          <div class="s-card">
            <h3 class="s-h3">{{ t('home.start.calcTitle') }}</h3>
            <p class="s-body">{{ t('home.start.calcBody') }}</p>
            <div><a class="s-btn s-btn--primary" [href]="lp('/calculator')">{{ t('home.start.calcCta') }}</a></div>
            <p class="s-start__label">{{ t('home.start.quickLabel') }}</p>
            <ul class="s-chips">
              @for (q of quickTargets; track q.href) {
                <li><a class="s-chip" [href]="lp(q.href)">{{ t('macrosPage.sibling.' + q.goal, { weight: q.weight }) }}</a></li>
              }
            </ul>
          </div>
          <div id="compare" class="s-card">
            <h3 class="s-h3">{{ t('home.start.compareTitle') }}</h3>
            <p class="s-body">{{ t('home.start.compareBody') }}</p>
            <ul class="s-chips" style="margin-top: 6px">
              @for (v of vs; track v.slug) {
                <li><a class="s-chip" [href]="lp('/vs/' + v.slug)">{{ t('home.start.vsChip', { name: v.name }) }}</a></li>
              }
            </ul>
            <a class="s-arrow" [href]="lp('/faq')" style="margin-top: auto">{{ t('home.start.faqLink') }}</a>
          </div>
        </div>
      </div>
    </section>

    <!-- 8. Closing CTA -->
    <section class="s-sec s-sec--alt s-final" aria-labelledby="final-title">
      <div class="s-wrap s-reveal">
        <p class="s-eyebrow" style="justify-content: center">{{ t('home.final.eyebrow') }}</p>
        <h2 id="final-title" class="s-h2">{{ t('home.final.title') }}</h2>
        <p class="s-lead">{{ t('home.final.lead') }}</p>
        <app-store-badges />
        <p class="s-final__note">{{ t('home.final.note') }} <a class="s-link" [href]="lp('/download')">{{ t('home.final.more') }}</a></p>
      </div>
    </section>

    </ng-container>
  `,
})
export class LandingComponent {
  private readonly firestore = inject(Firestore);
  private readonly i18n = inject(TranslationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly vs = VS_LINKS;

  protected readonly facts = ['free', 'measured', 'ways', 'ads'] as const;
  protected readonly steps = ['step1', 'step2', 'step3'] as const;
  protected readonly pledges = ['p1', 'p2', 'p3', 'p4'] as const;
  protected readonly wedgeRows = ['barcode', 'photo', 'progression', 'adaptive'] as const;

  /** Four columns × four rows at desktop: three tall tiles carry captures. */
  private readonly allTiles: ReadonlyArray<{ k: string; icon: keyof typeof ICONS; wide?: boolean; shot?: ScreenId; alt?: string }> = [
    { k: 'train', icon: 'dumbbell', shot: 'train-next-up', alt: 'train' },
    { k: 'scan', icon: 'camera' },
    { k: 'search', icon: 'barcode', shot: 'add-food-search', alt: 'search' },
    { k: 'voice', icon: 'mic' },
    { k: 'coach', icon: 'chat', shot: 'coach', alt: 'coach' },
    { k: 'protein', icon: 'target' },
    { k: 'fasting', icon: 'timer' },
    { k: 'sync', icon: 'heart', wide: true },
    { k: 'watch', icon: 'watch', wide: true },
    { k: 'import', icon: 'import', wide: true },
  ];

  /** A tile shows its capture only when one exists in this language; without
   *  it the tile goes wide instead of tall and moves down to the wide row
   *  (before `sync`), so the 4-column grid still closes with no holes
   *  (a wide tile among the tall ones left two empty cells, W2). */
  protected readonly tiles = computed(() => {
    const lang = this.i18n.language();
    const kept: Array<(typeof this.allTiles)[number]> = [];
    const widened: Array<(typeof this.allTiles)[number]> = [];
    for (const f of this.allTiles) {
      if (f.shot && !hasScreen(f.shot, lang)) widened.push({ ...f, shot: undefined, wide: true });
      else kept.push(f);
    }
    const at = kept.findIndex((f) => f.k === 'sync');
    kept.splice(at < 0 ? kept.length : at, 0, ...widened);
    return kept;
  });

  /** Two columns (tablet): a capture fills two cells, so an odd total is closed by a wide last tile. */
  protected readonly odd = computed(() => this.tiles().reduce((n, f) => n + (f.shot ? 2 : 1), 0) % 2 === 1);

  /** Lifting behind Today in English; the weekly budget in Spanish until the
   *  es-PR Train captures are redone (screens.ts). */
  protected readonly heroBack = computed<ScreenId>(() =>
    hasScreen('train-session', this.i18n.language()) ? 'train-session' : 'trends-week',
  );

  protected readonly quickTargets = [
    { goal: 'lose', weight: 150 }, { goal: 'lose', weight: 180 }, { goal: 'lose', weight: 220 },
    { goal: 'maintain', weight: 150 }, { goal: 'maintain', weight: 180 }, { goal: 'gain', weight: 170 },
  ].map((q) => ({ ...q, href: `/macros/${q.goal}/${q.weight}-lb` }));

  /** Constant, in-file SVG markup — trusted so the sanitizer keeps the <svg>. */
  protected readonly icons = Object.fromEntries(
    Object.entries(ICONS).map(([k, v]) => [k, inject(DomSanitizer).bypassSecurityTrustHtml(v)]),
  ) as Record<keyof typeof ICONS, SafeHtml>;

  /** `public/stats.totalUsers`, rounded down to 10, shown only at ≥100:
   *  "join 7 people" is worse than saying nothing. */
  protected readonly signups = signal<number | null>(null);

  constructor() {
    void this.loadSignups();
    afterNextRender(() => {
      this.armReveal();
      // "Features" / "Compare" from another page: the browser looked for the
      // section before this component rendered it, so scroll there now.
      const target = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
      target?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
  }

  protected lp(path: string): string {
    return localizedPath(path, this.i18n.language());
  }

  private armReveal(): void {
    const root = this.host.nativeElement;
    if (typeof IntersectionObserver === 'undefined') return;
    root.classList.add('s-motion');
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('s-in');
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
    );
    root.querySelectorAll('.s-reveal').forEach((el) => io.observe(el));
  }

  private async loadSignups(): Promise<void> {
    try {
      const snap = await getDoc(doc(this.firestore, 'public', 'stats'));
      const total = (snap.data()?.['totalUsers'] as number | undefined) ?? 0;
      if (total >= 100) this.signups.set(Math.floor(total / 10) * 10);
    } catch { /* non-critical: the hero reads fine without it */ }
  }
}

/** 24-px line icons (decorative; every tile's meaning is in its heading). */
const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  camera: svg('<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>'),
  barcode: svg('<path d="M4 6v12M7 6v12M10.5 6v12M14 6v12M16.5 6v12M20 6v12"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  target: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>'),
  chat: svg('<path d="M20 12a7.5 7.5 0 0 1-11.2 6.5L4 20l1.5-4.6A7.5 7.5 0 1 1 20 12z"/>'),
  timer: svg('<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
  heart: svg('<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.4 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M7 12h2.5l1.2-2.2 2 4.4 1.3-2.2H17"/>'),
  watch: svg('<rect x="6.5" y="6" width="11" height="12" rx="3"/><path d="M9 6l.6-3h4.8L15 6M9 18l.6 3h4.8L15 18M12 10v2.5l1.5 1"/>'),
  dumbbell: svg('<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>'),
  import: svg('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>'),
} as const;
