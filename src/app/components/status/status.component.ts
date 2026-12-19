import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Firestore, doc, getDoc, Timestamp } from '@angular/fire/firestore';
import { TranslationService } from '../../services/translation.service';
import { localizedPath } from '../../i18n/locale-path';

type Health = 'healthy' | 'degraded' | 'down' | 'unknown';
type FetchStatus = 'loading' | 'ready' | 'error';

/**
 * Public /status route — a lightweight dashboard showing whether the
 * backing services are alive. The signal is a Cloud Functions-written
 * heartbeat doc at `/status/heartbeat`. `statusPulse` runs every 15
 * minutes; we flag "healthy" under 20 min, "degraded" under 45 min,
 * "down" beyond that.
 *
 * The fact that this page renders at all proves hosting + client
 * fetch-to-Firestore work. The heartbeat specifically covers the
 * Cloud Functions scheduler + admin-SDK write path.
 */
@Component({
  selector: 'app-status',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <div class="s-wrap s-faq-layout">
        <header class="s-page-head s-faq-layout__head">
          <h1 class="s-h1">{{ t('status.titleLead') }} {{ t('status.titleEm') }}</h1>
          <p class="s-lead">{{ t('status.subtitle') }}</p>
        </header>
        <div>

        @if (fetchStatus() === 'loading') {
          <p class="s-loading" role="status"><span class="s-spinner" aria-hidden="true"></span>{{ t('status.checking') }}</p>
        } @else {
          <section class="s-card" aria-live="polite" [attr.aria-label]="t('status.overall')">
            <p style="display: flex; align-items: center; gap: 14px; margin: 0">
              <span class="s-status-dot" [class]="dotClass()" aria-hidden="true"></span>
              <span class="s-h3" style="font-size: 1.5rem">{{ t('status.label.' + health()) }}</span>
            </p>
            <p class="s-body" style="margin-top: 10px">{{ t('status.summary.' + health()) }}</p>
            @if (fetchStatus() === 'ready' && lastPulseAt()) {
              <p class="s-small" style="margin-top: 10px">{{ t('status.lastPulse', { ago: ageLabel() }) }}</p>
            } @else if (fetchStatus() === 'error') {
              <p class="s-error" role="alert">{{ t('status.fetchError') }}</p>
            }
          </section>

          <ul class="s-rows" style="margin-top: 20px" [attr.aria-label]="t('status.services')">
            <li>
              <span>{{ t('status.service.hosting') }}</span>
              <span class="s-state"><span class="s-status-dot s-status-dot--ok" aria-hidden="true"></span>{{ t('status.state.up') }}</span>
            </li>
            <li>
              <span>{{ t('status.service.firestore') }}</span>
              <span class="s-state">
                <span class="s-status-dot" [class.s-status-dot--ok]="fetchStatus() === 'ready'" [class.s-status-dot--bad]="fetchStatus() !== 'ready'" aria-hidden="true"></span>
                {{ fetchStatus() === 'ready' ? t('status.state.up') : t('status.state.unreachable') }}
              </span>
            </li>
            <li>
              <span>{{ t('status.service.scheduler') }}</span>
              <span class="s-state"><span class="s-status-dot" [class]="dotClass()" aria-hidden="true"></span>{{ t('status.job.' + health()) }}</span>
            </li>
          </ul>
        }

        <p style="margin-top: 32px; display: flex; flex-wrap: wrap; gap: 12px 28px">
          <a class="s-arrow" [href]="lp('/support')">{{ t('status.supportLink') }}</a>
          <a class="s-arrow" [href]="lp('/changelog')">{{ t('status.changelogLink') }}</a>
        </p>
        </div>
      </div>
    </div>
    </ng-container>
  `,
})
export class StatusComponent {
  private readonly firestore = inject(Firestore);
  private readonly translation = inject(TranslationService);

  protected readonly fetchStatus = signal<FetchStatus>('loading');
  protected readonly lastPulseAt = signal<Date | null>(null);
  /** Recomputed on each fetch; not a live clock. The page is static
      enough that we don't need a timer updating "N min ago" every
      second — the fetched timestamp is what matters. */
  protected readonly health = computed<Health>(() => {
    // Our own read failing says nothing about the jobs: unknown, not an outage.
    if (this.fetchStatus() === 'error') return 'unknown';
    if (this.fetchStatus() !== 'ready') return 'unknown';
    const at = this.lastPulseAt();
    if (!at) return 'unknown';
    const ageMs = Date.now() - at.getTime();
    if (ageMs < 20 * 60 * 1000) return 'healthy';
    if (ageMs < 45 * 60 * 1000) return 'degraded';
    return 'down';
  });

  /** The dot is decoration: every state is also spelled out in text. */
  protected readonly dotClass = computed(() => {
    switch (this.health()) {
      case 'healthy':  return 's-status-dot s-status-dot--ok';
      case 'degraded': return 's-status-dot s-status-dot--warn';
      case 'down':     return 's-status-dot s-status-dot--bad';
      default:         return 's-status-dot';
    }
  });

  protected lp(path: string): string {
    return localizedPath(path, this.translation.language());
  }

  protected readonly ageLabel = computed(() => {
    const at = this.lastPulseAt();
    if (!at) return '';
    const mins = Math.max(0, Math.round((Date.now() - at.getTime()) / 60_000));
    if (mins < 1) return this.translation.t('status.ago.now');
    if (mins === 1) return this.translation.t('status.ago.min');
    if (mins < 60) return this.translation.t('status.ago.mins', { n: mins });
    const hours = Math.round(mins / 60);
    if (hours === 1) return this.translation.t('status.ago.hour');
    return this.translation.t('status.ago.hours', { n: hours });
  });

  constructor() {
    this.load();
  }

  private async load(): Promise<void> {
    try {
      const ref = doc(this.firestore, 'status/heartbeat');
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as { lastPulseAt?: Timestamp };
        if (data.lastPulseAt) this.lastPulseAt.set(data.lastPulseAt.toDate());
      }
      this.fetchStatus.set('ready');
    } catch (err) {
      console.error('Failed to load status heartbeat:', err);
      this.fetchStatus.set('error');
    }
  }
}
