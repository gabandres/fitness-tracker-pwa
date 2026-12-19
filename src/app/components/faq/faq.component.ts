import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { AnalyticsService } from '../../services/analytics.service';
import { localizedPath } from '../../i18n/locale-path';

interface FaqItem { q: string; a: string; }
interface FaqGroup { title: string; items: FaqItem[]; }

/**
 * Public FAQ at /faq. Targets "people also ask" boxes for fitness +
 * macro queries — Google now sources answers in the SERP itself, so
 * thin pages with structured Q&A out-perform long-form blog posts for
 * acquisition. Each Q is rendered as a `<details>` so the page is
 * crawlable but compact for users.
 *
 * The matching FAQPage JSON-LD is injected at build time by
 * scripts/prerender-seo.mjs — see the /faq entry there. Without that
 * structured data Google won't promote the answers into the rich
 * snippet slots, which is the entire reason this page exists.
 */
@Component({
  selector: 'app-faq',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <div class="s-wrap s-faq-layout">
        <header class="s-page-head s-faq-layout__head">
          <p class="s-eyebrow">{{ t('faq.eyebrow') }}</p>
          <h1 class="s-h1">{{ t('faq.title') }}</h1>
          <p class="s-lead">{{ t('faq.intro') }}</p>
          <p class="s-small" style="margin-top: 20px">{{ t('faq.contactLead') }} <a class="s-link" href="mailto:support&#64;ignia.fit">support&#64;ignia.fit</a></p>
          <p class="s-small" style="margin-top: 12px"><a class="s-link" [href]="lp('/support')">{{ t('site.footer.support') }}</a> · <a class="s-link" [href]="lp('/download')">{{ t('site.footer.download') }}</a></p>
        </header>
        <div>
          @for (group of groups(); track group.title) {
            <section class="s-faq-group" [attr.aria-labelledby]="'faq-g' + $index">
              <h2 class="s-h3" [id]="'faq-g' + $index">{{ group.title }}</h2>
              <div class="s-faq">
                @for (item of group.items; track item.q) {
                  <details>
                    <summary>{{ item.q }}</summary>
                    <div class="s-faq__a"><p>{{ item.a }}</p></div>
                  </details>
                }
              </div>
            </section>
          }
          <aside class="s-cta" style="margin-top: clamp(40px, 6vw, 64px)" [attr.aria-label]="t('faq.ctaTitle')">
            <div>
              <h2 class="s-h3">{{ t('faq.ctaTitle') }}</h2>
              <p>{{ t('faq.ctaBody') }}</p>
            </div>
            <div class="s-cta__actions">
              <a class="s-btn s-btn--primary" [href]="lp('/calculator')" (click)="trackCtaClick()">{{ t('faq.ctaButton') }}</a>
            </div>
          </aside>
        </div>
      </div>
    </div>
    </ng-container>
  `,
})
export class FaqComponent {
  private readonly translation = inject(TranslationService);
  private readonly analytics = inject(AnalyticsService);

  /** Pulls the grouped array of {q, a} from the translation file so en + es-PR
   *  can diverge per-locale without code changes. Recomputed when the
   *  user toggles language. */
  protected readonly groups = computed<FaqGroup[]>(() => {
    // Language read for reactivity so the array re-resolves on toggle.
    this.translation.language();
    const raw = this.translation.tObject<FaqGroup[]>('faq.groups');
    return Array.isArray(raw) ? raw : [];
  });

  constructor() {
    effect(() => {
      this.translation.language();
      if (typeof document === 'undefined') return;
      document.title = this.translation.t('faq.pageTitle');
    });
    this.analytics.track('faq_viewed');
  }

  protected lp(path: string): string {
    return localizedPath(path, this.translation.language());
  }

  protected trackCtaClick(): void {
    this.analytics.track('faq_cta_calculator');
  }
}
