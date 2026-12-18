import { ChangeDetectionStrategy, Component, inject, signal, OnInit } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { localizedPath } from '../../i18n/locale-path';
import { TranslationService } from '../../services/translation.service';
import {
  Firestore, collection, query, orderBy, limit, getDocs, Timestamp,
} from '@angular/fire/firestore';

interface PublicProfileSummary {
  slug: string;
  displayName: string;
  startWeight: number | null;
  currentWeight: number | null;
  totalChange: number | null;
  startedAt: Timestamp | null;
}

type FetchStatus = 'loading' | 'ready' | 'error';

/**
 * `/transformations` — public gallery of opted-in profiles, ordered by
 * most recent update. Each tile is a brag-card linking to `/u/<slug>`.
 * Self-perpetuating SEO surface: every new public profile boosts the
 * page's social proof + every visitor who clicks a tile sees the OG
 * image embed land in their next share.
 *
 * Firestore rules allow anonymous read on `publicProfiles`, so this
 * page works without sign-in. Limit is hard-capped at 50 — pagination
 * via lastDocSnapshot can come later if the gallery actually grows
 * past one screenful.
 */
@Component({
  selector: 'app-transformations',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <section class="s-wrap">
        <header class="s-page-head" style="max-width: 760px">
          <p class="s-eyebrow">{{ t('transformations.section') }}</p>
          <h1 class="s-h1">{{ t('transformations.titleLead') }} <em>{{ t('transformations.titleEm') }}</em></h1>
          <!-- The lead describes the cards; with none it would promise what isn't there. -->
          @if (status() !== 'ready' || profiles().length > 0) {
            <p class="s-lead">{{ t('transformations.subtitle') }}</p>
          }
        </header>

        @if (status() === 'loading') {
          <p class="s-loading" role="status"><span class="s-spinner" aria-hidden="true"></span>{{ t('transformations.loading') }}</p>
        } @else if (status() === 'error') {
          <div class="s-card" role="alert"><p class="s-body">{{ t('transformations.error') }}</p></div>
        } @else if (profiles().length === 0) {
          <div class="s-calc__empty" style="margin-top: 0; text-align: left; padding: 28px">
            <p>{{ t('transformations.empty') }}</p>
          </div>
        } @else {
          <ul class="s-cards" role="list">
            @for (p of profiles(); track p.slug) {
              <li>
                <a class="s-card s-card--link" [href]="lp('/u/' + p.slug)">
                  <p class="s-small">{{ headlineFor(p) }}</p>
                  <h2 class="s-h3" style="margin-top: 4px">{{ p.displayName }}</h2>
                  <dl class="s-mini">
                    <div><dt>{{ t('transformations.start') }}</dt><dd class="s-num">{{ fmtWeight(p.startWeight) }} lb</dd></div>
                    <div><dt>{{ t('transformations.current') }}</dt><dd class="s-num">{{ fmtWeight(p.currentWeight) }} lb</dd></div>
                  </dl>
                  @if (p.startedAt) {
                    <p class="s-small" style="margin-top: 12px">{{ subtitleFor(p) }}</p>
                  }
                </a>
              </li>
            }
          </ul>
        }

        <aside class="s-cta" style="margin-top: clamp(40px, 6vw, 64px)" [attr.aria-label]="t('transformations.ctaTitle')">
          <div>
            <h2 class="s-h3">{{ t('transformations.ctaTitle') }}</h2>
            <p>{{ t('transformations.ctaBody') }}</p>
          </div>
          <div class="s-cta__actions">
            <a class="s-btn s-btn--primary" [href]="lp('/calculator')">{{ t('transformations.ctaButton') }}</a>
          </div>
        </aside>
      </section>
    </div>
    </ng-container>
  `,
})
export class TransformationsComponent implements OnInit {
  private readonly firestore = inject(Firestore);
  private readonly i18n = inject(TranslationService);

  protected lp(path: string): string {
    return localizedPath(path, this.i18n.language());
  }

  protected readonly status = signal<FetchStatus>('loading');
  protected readonly profiles = signal<PublicProfileSummary[]>([]);

  ngOnInit(): void {
    // Hidden since 2026-12-18 (owner): reachable by URL only, never indexed.
    // The prerendered file carries the same tag (prerender-seo.mjs).
    if (typeof document !== 'undefined' && !document.querySelector('meta[name="robots"]')) {
      const meta = document.createElement('meta');
      meta.name = 'robots';
      meta.content = 'noindex';
      document.head.appendChild(meta);
    }
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const ref = collection(this.firestore, 'publicProfiles');
      const q = query(ref, orderBy('updatedAt', 'desc'), limit(50));
      const snap = await getDocs(q);
      const items: PublicProfileSummary[] = snap.docs.map((d) => {
        const data = d.data() as Partial<PublicProfileSummary>;
        return {
          slug: d.id,
          displayName: data.displayName || 'Ignia user',
          startWeight: data.startWeight ?? null,
          currentWeight: data.currentWeight ?? null,
          totalChange: data.totalChange ?? null,
          startedAt: (data.startedAt as Timestamp | undefined) ?? null,
        };
      });
      this.profiles.set(items);
      this.status.set('ready');
      this.injectJsonLd(items);
    } catch (err) {
      console.error('TransformationsComponent load failed', err);
      this.status.set('error');
    }
  }

  private injectJsonLd(items: PublicProfileSummary[]): void {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById('transformations-jsonld');
    if (existing) existing.remove();
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Transformations · Ignia',
      url: 'https://ignia.fit/transformations',
      description: 'Real users tracking calories, protein, and weight with Ignia.',
      hasPart: items.slice(0, 20).map((p) => ({
        '@type': 'Person',
        name: p.displayName,
        url: `https://ignia.fit/u/${p.slug}`,
      })),
    };
    const script = document.createElement('script');
    script.id = 'transformations-jsonld';
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(ld);
    document.head.appendChild(script);
  }

  protected fmtWeight(w: number | null): string {
    if (w == null) return '—';
    return w.toFixed(1);
  }

  protected headlineFor(p: PublicProfileSummary): string {
    if (p.totalChange != null && p.totalChange < 0) {
      return `Lost ${Math.abs(p.totalChange).toFixed(1)} lb`;
    }
    if (p.totalChange != null && p.totalChange > 0) {
      return `Gained ${Math.abs(p.totalChange).toFixed(1)} lb`;
    }
    return 'Progress';
  }

  protected subtitleFor(p: PublicProfileSummary): string {
    if (!p.startedAt) return '';
    const months = (Date.now() - p.startedAt.toMillis()) / (30 * 24 * 60 * 60 * 1000);
    if (months < 1) return 'Tracking < 1 month';
    if (months < 12) return `Tracking ${Math.round(months)} months`;
    return `Tracking ${Math.round(months / 12)} year${months > 24 ? 's' : ''}`;
  }
}
