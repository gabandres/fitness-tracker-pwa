import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { CALCULATOR_KEYS, TARGET_SEEDS, VS_LINKS, lp, otherLangHref, variantLabel } from './site-links';

/**
 * The site map footer, for pages that do not already carry one.
 *
 * Every prerendered page ships a static `<footer class="ig-sm">` after
 * `<app-root>` (scripts/prerender-seo.mjs — the crawl graph that does not
 * depend on JavaScript). Where that footer exists this component renders
 * nothing, so a page never shows two; where it does not (`/`, `/es/`, the
 * SPA-only routes and `ng serve`) it renders the same groups with the same
 * classes, so the two are indistinguishable.
 */
@Component({
  selector: 'app-site-footer',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!hasStaticFooter) {
      <ng-container *transloco="let t">
        <footer class="ig-sm" [attr.aria-label]="t('site.footer.label')">
          <div class="ig-sm__in">
            <div class="ig-sm__brand">
              <a [href]="link('/')" class="s-brand" style="min-height: 0">
                <img src="/icons/icon-72x72.png" width="28" height="28" alt="" loading="lazy" />
                <span>Ignia</span>
              </a>
              <p>{{ t('site.footer.tagline') }}</p>
            </div>
            <ul>
              <li><h2>{{ t('site.footer.calculators') }}</h2></li>
              <li><a [href]="link('/calculator')">{{ t('site.footer.calculator') }}</a></li>
              @for (v of calculators; track v.slug) {
                <li><a [href]="link('/' + v.slug)">{{ label(t('calcVariants.' + v.key + '.title')) }}</a></li>
              }
            </ul>
            <ul>
              <li><h2>{{ t('site.footer.compare') }}</h2></li>
              @for (v of vs; track v.slug) {
                <li><a [href]="link('/vs/' + v.slug)">vs {{ v.name }}</a></li>
              }
            </ul>
            <ul>
              <li><h2>{{ t('site.footer.targets') }}</h2></li>
              @for (s of targets; track s.goal + s.weight) {
                <li><a [href]="link('/macros/' + s.goal + '/' + s.weight + '-lb')">{{ t('site.goal.' + s.goal) }} · {{ s.weight }} lb</a></li>
              }
              <li><a [href]="link('/calculator')">{{ t('site.footer.allWeights') }}</a></li>
            </ul>
            <ul>
              <li><h2>{{ t('site.footer.product') }}</h2></li>
              <li><a [href]="link('/')">{{ t('site.footer.home') }}</a></li>
              <li><a [href]="link('/download')">{{ t('site.footer.download') }}</a></li>
              <li><a [href]="link('/faq')">{{ t('site.footer.faq') }}</a></li>
              <li><a [href]="link('/support')">{{ t('site.footer.support') }}</a></li>
              <li><a [href]="link('/transformations')">{{ t('site.footer.transformations') }}</a></li>
              <li><a [href]="link('/changelog')">{{ t('site.footer.changelog') }}</a></li>
              <li><a [href]="link('/status')">{{ t('site.footer.status') }}</a></li>
            </ul>
            <ul>
              <li><h2>{{ t('site.footer.legal') }}</h2></li>
              <li><a [href]="link('/privacy')">{{ t('site.footer.privacy') }}</a></li>
              <li><a [href]="link('/terms')">{{ t('site.footer.terms') }}</a></li>
              <li><a href="mailto:support&#64;ignia.fit">{{ t('site.footer.contact') }}</a></li>
            </ul>
          </div>
          <div class="ig-sm__foot">
            <p>{{ t('site.footer.madeBy') }} <a href="https://bermudezsystems.com/" rel="noopener">Bermudez Systems LLC</a> · © {{ year }} · {{ t('app.footer.dataCredit') }}</p>
            <a [href]="otherLang" [attr.hreflang]="otherLangCode()" [attr.lang]="otherLangCode()">{{ t('site.nav.langSwitch') }}</a>
          </div>
        </footer>
      </ng-container>
    }
  `,
})
export class SiteFooterComponent {
  private readonly i18n = inject(TranslationService);

  /** The prerendered static footer, if this page was served with one. */
  protected readonly hasStaticFooter =
    typeof document !== 'undefined' && !!document.querySelector('body > footer.ig-sm');

  protected readonly calculators = CALCULATOR_KEYS;
  protected readonly vs = VS_LINKS;
  protected readonly targets = TARGET_SEEDS;
  protected readonly year = new Date().getFullYear();
  protected readonly otherLang = otherLangHref(location.pathname);
  protected readonly otherLangCode = computed(() => (this.i18n.language() === 'es-PR' ? 'en' : 'es'));

  protected link(path: string): string {
    return lp(path, this.i18n.language());
  }

  protected label(title: string): string {
    return variantLabel(title);
  }
}
