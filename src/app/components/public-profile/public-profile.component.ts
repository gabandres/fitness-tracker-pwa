import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { Firestore, doc, getDoc, Timestamp } from '@angular/fire/firestore';
import { localizedPath, stripLangPrefix } from '../../i18n/locale-path';
import { bcp47ForLang } from '../../utils/locale';
import { TranslationService } from '../../services/translation.service';

interface PublicProfile {
  slug: string;
  displayName: string;
  startWeight: number | null;
  currentWeight: number | null;
  totalChange: number | null;
  goalWeight: number | null;
  startedAt: Timestamp | null;
}

type FetchStatus = 'loading' | 'ready' | 'notFound' | 'error';

/**
 * Public profile page at `/u/<slug>`. Reads the `publicProfiles/{slug}`
 * mirror written by the `onUserUpdateMirrorPublicProfile` trigger. No
 * auth required — Firestore rules allow anonymous read on this collection.
 *
 * The page is intentionally minimal: a transformation card with start →
 * current → goal weights and a CTA to the calculator/landing. Designed
 * for sharing in fitness Discords / subreddits as social proof.
 */
@Component({
  selector: 'app-public-profile',
  standalone: true,
  imports: [DecimalPipe, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <section class="s-wrap s-wrap--narrow">
        @if (status() === 'loading') {
          <p class="s-loading" role="status"><span class="s-spinner" aria-hidden="true"></span>{{ t('publicProfile.loading') }}</p>
        } @else if (status() === 'notFound') {
          <div class="s-message" style="padding-block: 24px">
            <h1 class="s-h1">{{ t('publicProfile.notFoundTitle') }}</h1>
            <p class="s-lead">{{ t('publicProfile.notFoundBody') }}</p>
            <div class="s-message__actions"><a class="s-btn s-btn--primary" [href]="lp('/')">{{ t('publicProfile.notFoundCta') }}</a></div>
          </div>
        } @else if (status() === 'error') {
          <div class="s-card" role="alert">
            <p class="s-body">{{ t('publicProfile.errorBody') }}</p>
          </div>
        } @else if (profile(); as p) {
          <header class="s-page-head">
            <p class="s-eyebrow">{{ t('publicProfile.section') }}</p>
            <h1 class="s-h1">{{ headline() }}</h1>
            <p class="s-lead">{{ subtitle() }}</p>
          </header>
          <dl class="s-readout s-readout--3">
            <div><dt>{{ t('publicProfile.start') }}</dt><dd>{{ p.startWeight != null ? (p.startWeight | number: '1.0-1') : '—' }}<small>lb</small></dd></div>
            <div><dt>{{ t('publicProfile.current') }}</dt><dd>{{ p.currentWeight != null ? (p.currentWeight | number: '1.0-1') : '—' }}<small>lb</small></dd></div>
            <div><dt>{{ t('publicProfile.goal') }}</dt><dd>{{ p.goalWeight != null ? (p.goalWeight | number: '1.0-1') : '—' }}<small>lb</small></dd></div>
          </dl>
          @if (weeksTracked() != null) {
            <p class="s-small" style="margin-top: 12px">{{ t('publicProfile.weeksTracked', { n: weeksTracked() }) }}</p>
          }
          <aside class="s-cta" style="margin-top: clamp(40px, 6vw, 64px)" [attr.aria-label]="t('publicProfile.ctaTitle')">
            <div>
              <h2 class="s-h3">{{ t('publicProfile.ctaTitle') }}</h2>
              <p>{{ t('publicProfile.ctaBody') }}</p>
            </div>
            <div class="s-cta__actions">
              <a class="s-btn s-btn--primary" [href]="lp('/calculator')">{{ t('publicProfile.ctaButton') }}</a>
            </div>
          </aside>
        }
      </section>
    </div>
    </ng-container>
  `,
  styles: [
    `:host ::ng-deep .v2-h2 { font-size: 1.5rem; }`,
  ],
})
export class PublicProfileComponent implements OnInit {
  private readonly firestore = inject(Firestore);
  private readonly translation = inject(TranslationService);

  protected lp(path: string): string {
    return localizedPath(path, this.translation.language());
  }

  protected readonly status = signal<FetchStatus>('loading');
  protected readonly profile = signal<PublicProfile | null>(null);

  // Headline and subtitle were the last hardcoded English on this page, and
  // it is the one page a stranger can land on from search — including a
  // Spanish stranger, since /u/<slug> is public and indexed. The date also
  // read the DEVICE locale rather than the app's.
  protected readonly headline = computed(() => {
    const p = this.profile();
    if (!p) return '';
    const name = p.displayName;
    if (p.totalChange != null && p.totalChange !== 0) {
      const key = p.totalChange < 0 ? 'headlineLost' : 'headlineGained';
      return this.translation.t(`publicProfile.${key}`, {
        name,
        lbs: Math.abs(p.totalChange).toFixed(1),
      });
    }
    return this.translation.t('publicProfile.headlineProgress', { name });
  });

  protected readonly subtitle = computed(() => {
    const p = this.profile();
    if (!p?.startedAt) return '';
    const date = p.startedAt
      .toDate()
      .toLocaleDateString(bcp47ForLang(this.translation.language()), {
        month: 'short',
        year: 'numeric',
      });
    return this.translation.t('publicProfile.trackingSince', { date });
  });

  protected readonly weeksTracked = computed(() => {
    const p = this.profile();
    if (!p?.startedAt) return null;
    const days = (Date.now() - p.startedAt.toMillis()) / (24 * 60 * 60 * 1000);
    return Math.max(1, Math.round(days / 7));
  });

  ngOnInit(): void {
    void this.load();
  }

  private slugFromUrl(): string | null {
    const m = /^\/u\/([a-z0-9-]+)\/?$/.exec(
      stripLangPrefix(window.location.pathname.toLowerCase()),
    );
    return m ? m[1] : null;
  }

  private async load(): Promise<void> {
    const slug = this.slugFromUrl();
    if (!slug) {
      this.status.set('notFound');
      return;
    }
    try {
      const ref = doc(this.firestore, 'publicProfiles', slug);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.status.set('notFound');
        return;
      }
      const data = snap.data() as Partial<PublicProfile>;
      this.profile.set({
        slug,
        displayName: data.displayName || 'Ignia user',
        startWeight: data.startWeight ?? null,
        currentWeight: data.currentWeight ?? null,
        totalChange: data.totalChange ?? null,
        goalWeight: data.goalWeight ?? null,
        startedAt: (data.startedAt as Timestamp | undefined) ?? null,
      });
      this.status.set('ready');
    } catch (err) {
      console.error('PublicProfile load failed', err);
      this.status.set('error');
    }
  }
}
