import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';

@Component({
  selector: 'app-terms',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page"><div class="s-wrap" style="max-width: calc(1080px + 2 * var(--s-gutter))">
      @if (showAuthoritativeBanner()) {
        <p class="s-card s-card--flat s-small" style="margin-bottom: 32px; padding: 14px 18px">{{ t('legal.authoritativeBanner') }}</p>
      }

      <header class="s-page-head">
        <p class="s-eyebrow">{{ t('terms.section') }}</p>
        <h1 class="s-h1">{{ t('terms.titleLead') }} <em>{{ t('terms.titleEm') }}</em></h1>
        <p class="s-meta">{{ t('terms.lastUpdated') }}</p>
      </header>
      <div class="s-legal">
        <nav class="s-toc" [attr.aria-label]="t('site.toc')">
          <p class="s-small" style="font-weight: 600; color: var(--s-ink); margin-bottom: 8px">{{ t('site.toc') }}</p>
          <ol>
            <li><a href="#deal">{{ t('terms.dealHeading') }}</a></li>
            <li><a href="#med">{{ t('terms.medHeading') }}</a></li>
            <li><a href="#data">{{ t('terms.dataHeading') }}</a></li>
            <li><a href="#avail">{{ t('terms.availHeading') }}</a></li>
            <li><a href="#liability">{{ t('terms.liabilityHeading') }}</a></li>
            <li><a href="#arbitration">{{ t('terms.arbHeading') }}</a></li>
            <li><a href="#law">{{ t('terms.lawHeading') }}</a></li>
            <li><a href="#subscriptions">{{ t('terms.subsHeading') }}</a></li>
            <li><a href="#refunds">{{ t('terms.refundsHeading') }}</a></li>
            <li><a href="#contact">{{ t('terms.contactHeading') }}</a></li>
          </ol>
        </nav>
        <div>
      <div class="s-prose">
        <h2 id="deal">{{ t('terms.dealHeading') }}</h2>
        <p>{{ t('terms.dealBody') }}</p>

        <h2 id="med">{{ t('terms.medHeading') }}</h2>
        <p>{{ t('terms.medBody') }}</p>

        <h2 id="data">{{ t('terms.dataHeading') }}</h2>
        <p [innerHTML]="t('terms.dataBody')"></p>

        <h2 id="avail">{{ t('terms.availHeading') }}</h2>
        <p>{{ t('terms.availBody') }}</p>

        <h2 id="liability">{{ t('terms.liabilityHeading') }}</h2>
        <p>{{ t('terms.liabilityBody') }}</p>

        <h2 id="arbitration">{{ t('terms.arbHeading') }}</h2>
        <p [innerHTML]="t('terms.arbBody')"></p>

        <h2 id="law">{{ t('terms.lawHeading') }}</h2>
        <p>{{ t('terms.lawBody') }}</p>

        <h2 id="subscriptions">{{ t('terms.subsHeading') }}</h2>
        <p [innerHTML]="t('terms.subsBody')"></p>

        <h2 id="refunds">{{ t('terms.refundsHeading') }}</h2>
        <p [innerHTML]="t('terms.refundsBody')"></p>

        <h2 id="contact">{{ t('terms.contactHeading') }}</h2>
        <p [innerHTML]="t('terms.contactBody')"></p>
      </div>
        </div>
      </div>
    </div></div>
    </ng-container>
  `,
})
export class TermsComponent {
  private readonly translation = inject(TranslationService);
  protected readonly showAuthoritativeBanner = computed(
    () => this.translation.language() === 'es-PR',
  );
}
