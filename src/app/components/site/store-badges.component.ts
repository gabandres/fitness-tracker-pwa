import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from '../../services/translation.service';
import { APP_STORE_URL, PLAY_STORE_URL, appStoreBadgeSrc, playBadgeSrc } from '../../utils/app-store';

/** Both official store badges, one height. `appStoreUrl` lets the comparison
 *  pages send visitors to the Switchers custom product page. */
@Component({
  selector: 'app-store-badges',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 's-stores' },
  template: `
    <ng-container *transloco="let t">
      <a class="s-store" [href]="appStoreUrl()" rel="noopener" (click)="picked.emit('appstore')">
        <img [src]="appSrc()" [alt]="t('landing.appStoreAlt')" width="156" height="52"
          [attr.loading]="eager() ? 'eager' : 'lazy'" decoding="async" />
      </a>
      <a class="s-store s-store--play" [href]="playUrl" rel="noopener" (click)="picked.emit('play')">
        <img [src]="playSrc()" [alt]="t('landing.playStoreAlt')" width="175" height="52"
          [attr.loading]="eager() ? 'eager' : 'lazy'" decoding="async" />
      </a>
    </ng-container>
  `,
})
export class StoreBadgesComponent {
  private readonly i18n = inject(TranslationService);
  readonly appStoreUrl = input<string>(APP_STORE_URL);
  readonly eager = input(false);
  readonly picked = output<'appstore' | 'play'>();
  protected readonly playUrl = PLAY_STORE_URL;
  protected readonly appSrc = computed(() => appStoreBadgeSrc(this.i18n.language()));
  protected readonly playSrc = computed(() => playBadgeSrc(this.i18n.language()));
}
