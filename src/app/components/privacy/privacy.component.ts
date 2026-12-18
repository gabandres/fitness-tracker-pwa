import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../services/auth.service';
import { CallableGateway } from '../../services/callable.gateway';
import { TranslationService } from '../../services/translation.service';
import { extractErrorCode } from '../../models/error-codes';

type DeleteStatus = 'idle' | 'confirming' | 'deleting' | 'error';

@Component({
  selector: 'app-privacy',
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
        <p class="s-eyebrow">{{ t('privacy.section') }}</p>
        <h1 class="s-h1">{{ t('privacy.titleLead') }} <em>{{ t('privacy.titleEm') }}</em></h1>
        <p class="s-meta">{{ t('privacy.lastUpdated') }}</p>
      </header>
      <div class="s-legal">
        <nav class="s-toc" [attr.aria-label]="t('site.toc')">
          <p class="s-small" style="font-weight: 600; color: var(--s-ink); margin-bottom: 8px">{{ t('site.toc') }}</p>
          <ol>
            <li><a href="#store">{{ t('privacy.storeHeading') }}</a></li>
            <li><a href="#health">{{ t('privacy.healthHeading') }}</a></li>
            <li><a href="#gemini">{{ t('privacy.geminiHeading') }}</a></li>
            <li><a href="#dont">{{ t('privacy.dontHeading') }}</a></li>
            <li><a href="#call">{{ t('privacy.callHeading') }}</a></li>
            <li><a href="#delete-steps">{{ t('privacy.deleteStepsHeading') }}</a></li>
            <li><a href="#gdpr">{{ t('privacy.gdprHeading') }}</a></li>
            <li><a href="#ccpa">{{ t('privacy.ccpaHeading') }}</a></li>
            <li><a href="#jurisdiction">{{ t('privacy.jurisdictionHeading') }}</a></li>
            <li><a href="#medical">{{ t('privacy.medicalHeading') }}</a></li>
          </ol>
        </nav>
        <div>
      <div class="s-prose">
        <h2 id="store">{{ t('privacy.storeHeading') }}</h2>
        <p>{{ t('privacy.storeBody1') }}</p>
        <p>{{ t('privacy.storeBody2') }}</p>

        <!-- Apple requires HealthKit data handling to be disclosed in the
             privacy policy (5.1.3); the mobile app ships Health read+write. -->
        <h2 id="health">{{ t('privacy.healthHeading') }}</h2>
        <p>{{ t('privacy.healthBody') }}</p>

        <h2 id="gemini">{{ t('privacy.geminiHeading') }}</h2>
        <p>{{ t('privacy.geminiIntro') }}</p>
        <ul>
          <li [innerHTML]="t('privacy.geminiPhoto')"></li>
          <li [innerHTML]="t('privacy.geminiCoach')"></li>
        </ul>

        <h2 id="dont">{{ t('privacy.dontHeading') }}</h2>
        <ul>
          <li>{{ t('privacy.dontSell') }}</li>
          <li>{{ t('privacy.dontAds') }}</li>
          <li>{{ t('privacy.dontTrain') }}</li>
          <li>{{ t('privacy.dontShare') }}</li>
        </ul>

        <h2 id="call">{{ t('privacy.callHeading') }}</h2>
        <ul>
          <li [innerHTML]="t('privacy.callExport')"></li>
          <li [innerHTML]="t('privacy.callFullExport')"></li>
          <li [innerHTML]="t('privacy.callDelete')"></li>
          <li [innerHTML]="t('privacy.callQuestions')"></li>
        </ul>

        @if (auth.isSignedIn()) {
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 8px 0 16px">
            <button type="button" class="s-btn s-btn--secondary s-btn--sm" (click)="downloadFullExport()" [disabled]="exportStatus() === 'running'">
              {{ exportStatus() === 'running' ? t('privacy.exportRunning') : t('privacy.exportButton') }}
            </button>
            @if (exportStatus() === 'error') {
              <p class="s-error" role="alert" style="margin: 0">{{ exportError() }}</p>
            }
          </div>
        }

        <!-- Account deletion, spelled out. This is the page Google Play's
             "delete account URL" listing field points at, and the policy
             requires the STEPS to be legible to a signed-OUT visitor — which
             a reviewer always is. Everything below therefore renders
             unconditionally; the danger-zone card further down is the control
             itself, and it still requires a session. -->
        <h2 id="delete-steps">{{ t('privacy.deleteStepsHeading') }}</h2>
        <p>{{ t('privacy.deleteStepsIntro') }}</p>
        <ul>
          <li [innerHTML]="t('privacy.deleteStepsApp')"></li>
          <li [innerHTML]="t('privacy.deleteStepsWeb')"></li>
          <li [innerHTML]="t('privacy.deleteStepsNoAccess')"></li>
        </ul>
        <p [innerHTML]="t('privacy.deleteWhat')"></p>
        <p [innerHTML]="t('privacy.deleteRetention')"></p>

        <h2 id="gdpr">{{ t('privacy.gdprHeading') }}</h2>
        <p>{{ t('privacy.gdprBody') }}</p>
        <ul>
          <li>{{ t('privacy.gdprAccess') }}</li>
          <li>{{ t('privacy.gdprRectify') }}</li>
          <li>{{ t('privacy.gdprErase') }}</li>
          <li>{{ t('privacy.gdprPortable') }}</li>
          <li>{{ t('privacy.gdprRestrict') }}</li>
          <li>{{ t('privacy.gdprObject') }}</li>
        </ul>

        <h2 id="ccpa">{{ t('privacy.ccpaHeading') }}</h2>
        <p>{{ t('privacy.ccpaBody') }}</p>

        <h2 id="jurisdiction">{{ t('privacy.jurisdictionHeading') }}</h2>
        <p [innerHTML]="t('privacy.jurisdictionBody')"></p>

        <h2 id="medical">{{ t('privacy.medicalHeading') }}</h2>
        <p>{{ t('privacy.medicalBody') }}</p>
      </div>

      <!-- Danger zone: account deletion. Also anchor-linked as
           /privacy#delete from the settings sheet. -->
      <section id="delete" class="s-card s-danger" aria-labelledby="delete-title">
        <h2 id="delete-title" class="s-h3" style="color: var(--s-danger)">{{ t('privacy.dangerSection') }}</h2>
        @if (!auth.isSignedIn()) {
          <p class="s-body" style="margin-top: 8px">{{ t('privacy.signInFirst') }}</p>
        } @else if (deleteStatus() === 'idle') {
          <p class="s-body" style="margin: 8px 0 16px">{{ t('privacy.confirmEmail', { email: auth.user()?.email }) }}</p>
          <button type="button" class="s-btn s-btn--danger s-btn--sm" (click)="deleteStatus.set('confirming')">{{ t('privacy.deleteButton') }}</button>
        } @else if (deleteStatus() === 'confirming') {
          <p class="s-body" style="margin: 8px 0 16px">
            {{ t('privacy.typeDeletePrefix') }} <strong class="s-num">{{ t('privacy.typeDeleteWord') }}</strong> {{ t('privacy.typeDeleteSuffix') }}
          </p>
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">
            <input type="text" class="s-input" style="font-size: 1rem; min-height: 48px; max-width: 220px"
              [value]="confirmInput()" (input)="confirmInput.set($any($event.target).value)"
              [placeholder]="t('privacy.deletePlaceholder')" [attr.aria-label]="t('privacy.deletePlaceholder')" />
            <button type="button" class="s-btn s-btn--danger s-btn--sm" (click)="confirmDelete()"
              [disabled]="confirmInput().trim().toLowerCase() !== t('privacy.typeDeleteWord').toLowerCase()"
              [attr.aria-label]="t('privacy.confirmAria')">{{ t('privacy.confirm') }}</button>
            <button type="button" class="s-btn s-btn--secondary s-btn--sm" (click)="cancelDelete()">{{ t('privacy.cancel') }}</button>
          </div>
        } @else if (deleteStatus() === 'deleting') {
          <p class="s-loading" role="status" style="padding: 12px 0 0"><span class="s-spinner" aria-hidden="true"></span>{{ t('privacy.erasing') }}</p>
        } @else if (deleteStatus() === 'error') {
          <p class="s-error" role="alert">{{ errorMsg() }}</p>
          <button type="button" class="s-btn s-btn--secondary s-btn--sm" style="margin-top: 12px" (click)="deleteStatus.set('idle')">{{ t('privacy.tryAgain') }}</button>
        }
      </section>
        </div>
      </div>
    </div></div>
    </ng-container>
  `,
})
export class PrivacyComponent {
  protected readonly auth = inject(AuthService);
  private readonly callables = inject(CallableGateway);
  private readonly translation = inject(TranslationService);

  protected readonly deleteStatus = signal<DeleteStatus>('idle');
  protected readonly confirmInput = signal('');
  protected readonly errorMsg = signal('');
  protected readonly exportStatus = signal<'idle' | 'running' | 'error'>('idle');
  protected readonly exportError = signal('');

  protected readonly showAuthoritativeBanner = computed(
    () => this.translation.language() === 'es-PR',
  );

  protected async downloadFullExport(): Promise<void> {
    this.exportStatus.set('running');
    this.exportError.set('');
    try {
      const data = await this.callables.call<void, unknown>('exportUserData');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `ignia-export-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.exportStatus.set('idle');
    } catch (err) {
      this.exportStatus.set('error');
      const code = extractErrorCode(err);
      if (code) {
        const details = (err as { details?: Record<string, unknown> }).details ?? {};
        this.exportError.set(this.translation.tError(code, details));
      } else {
        this.exportError.set(err instanceof Error ? err.message : this.translation.t('privacy.errorFallback'));
      }
    }
  }

  protected cancelDelete(): void {
    this.deleteStatus.set('idle');
    this.confirmInput.set('');
  }

  protected async confirmDelete(): Promise<void> {
    const confirmWord = this.translation.t('privacy.typeDeleteWord').toLowerCase();
    if (this.confirmInput().trim().toLowerCase() !== confirmWord) return;
    this.deleteStatus.set('deleting');
    this.errorMsg.set('');

    try {
      await this.callables.call<void, { success: boolean }>('deleteAccount');
      // Cloud Function deletes Firestore + Auth user. Sign-out is automatic
      // once the auth user is gone, but we force it to unblock the UI.
      await this.auth.signOut();
      window.location.assign('/');
    } catch (err) {
      this.deleteStatus.set('error');
      const code = extractErrorCode(err);
      if (code) {
        const details = (err as { details?: Record<string, unknown> }).details ?? {};
        this.errorMsg.set(this.translation.tError(code, details));
      } else {
        this.errorMsg.set(err instanceof Error ? err.message : this.translation.t('privacy.errorFallback'));
      }
    }
  }
}
