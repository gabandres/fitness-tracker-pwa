import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { localizedPath } from '../../i18n/locale-path';

/**
 * Rendered whenever `detectRoute()` sees a path it doesn't recognize: says
 * plainly that the page doesn't exist and offers the four places visitors
 * usually want instead.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <section class="s-wrap s-message">
      <p class="s-message__code">{{ t('notFound.stamp') }}</p>
      <h1 class="s-h1">{{ t('notFound.titleLead') }} <em>{{ t('notFound.titleEm') }}</em></h1>
      <p class="s-lead">{{ t('notFound.body') }}</p>
      <div class="s-message__actions">
        <a class="s-btn s-btn--primary" [href]="lp('/')">{{ t('notFound.home') }}</a>
        <a class="s-btn s-btn--secondary" [href]="lp('/calculator')">{{ t('notFound.calculator') }}</a>
      </div>
      <p style="margin-top: 20px; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 24px">
        <a class="s-arrow" [href]="lp('/faq')">{{ t('notFound.faq') }}</a>
        <a class="s-arrow" [href]="lp('/changelog')">{{ t('notFound.changelog') }}</a>
      </p>
    </section>
    </ng-container>
  `,
})
export class NotFoundComponent {
  private readonly i18n = inject(TranslationService);

  protected lp(path: string): string {
    return localizedPath(path, this.i18n.language());
  }
}
