import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { localizedPath } from '../../i18n/locale-path';
import { StoreBadgesComponent } from '../site/store-badges.component';

/**
 * Where the logging app used to be (ADR-0036).
 *
 * Renders for `/app`, `/app/**`, `/history/**`, `/trends`, `/body`, `/train`
 * and `/onboarding` — the installed PWA's `start_url`, the tabs, and the
 * target of every "Open your log" button in every recap email ever sent. A
 * 404 there would read as data loss; this page says the browser version is
 * gone, that the data is not, and where the apps are.
 *
 * `noindex` because every one of these URLs was a signed-in surface and none
 * of them was ever meant to rank.
 */
@Component({
  selector: 'app-retired',
  standalone: true,
  imports: [TranslocoDirective, StoreBadgesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <section class="s-wrap s-message">
      <p class="s-eyebrow" style="justify-content: center">{{ t('retired.section') }}</p>
      <h1 class="s-h1">{{ t('retired.title') }}</h1>
      <p class="s-lead">{{ t('retired.body') }}</p>
      <p class="s-body" style="margin-top: 16px">{{ t('retired.dataSafe') }}</p>
      <app-store-badges />
      <p class="s-small" style="margin-top: 32px">
        {{ t('retired.exportLead') }}
        <a class="s-link" [href]="lp('/privacy')">{{ t('retired.exportLink') }}</a>
      </p>
    </section>
    </ng-container>
  `,
})
export class RetiredComponent {
  private readonly i18n = inject(TranslationService);
  protected lp(path: string): string {
    return localizedPath(path, this.i18n.language());
  }

  constructor() {
    // Belt and braces: the prerenderer never emits these URLs, but the SPA
    // shell they fall through to carries the homepage's indexable <head>.
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
  }
}
