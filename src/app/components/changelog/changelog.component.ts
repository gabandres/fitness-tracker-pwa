import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { marked } from 'marked';
import { TranslationService } from '../../services/translation.service';

type FetchStatus = 'loading' | 'ready' | 'error';

/**
 * Public /changelog route — renders `public/changelog-public.md`, a short
 * curated, user-facing list of highlights, so visitors and search engines
 * see proof of active development. Linked from the landing directory,
 * /status, the 404 page and the sitemap.
 *
 * Until 2026-10-15 this fetched the repo's CHANGELOG.md (copied to the
 * hosting root by angular.json), which is the internal engineering log —
 * ~310 KB of build ledgers, owner-data repairs and infrastructure notes,
 * published to anyone. Add a line to the public file when a release ships;
 * never point this back at CHANGELOG.md.
 */
@Component({
  selector: 'app-changelog',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <div class="s-page">
      <div class="s-wrap s-faq-layout">
        <header class="s-page-head s-faq-layout__head">
          <h1 class="s-h1">{{ t('changelog.section') }}</h1>
          <p class="s-lead">{{ t('changelog.subtitle') }} <a class="s-link" href="https://apps.apple.com/app/id6788589414" rel="noopener">{{ t('changelog.storeLink') }}</a>.</p>
        </header>
        <div>
        @if (status() === 'loading') {
          <p class="s-loading" role="status"><span class="s-spinner" aria-hidden="true"></span>{{ t('changelog.loading') }}</p>
        } @else if (status() === 'error') {
          <div class="s-card" role="alert">
            <p class="s-body">{{ t('changelog.error') }}</p>
            <button type="button" class="s-btn s-btn--secondary s-btn--sm" style="margin-top: 14px" (click)="retry()">{{ t('changelog.retry') }}</button>
          </div>
        } @else {
          <article class="s-prose s-changelog" [innerHTML]="html()"></article>
        }
        </div>
      </div>
    </div>
    </ng-container>
  `,
})
export class ChangelogComponent {
  protected readonly status = signal<FetchStatus>('loading');
  protected readonly html = signal<string>('');

  private readonly i18n = inject(TranslationService);

  constructor() {
    this.load();
  }

  protected retry(): void {
    this.status.set('loading');
    void this.load();
  }

  /** The Spanish page reads its own translated file. */
  private async load(): Promise<void> {
    try {
      const file = this.i18n.language() === 'es-PR' ? '/changelog-public.es.md' : '/changelog-public.md';
      const res = await fetch(file, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const md = await res.text();
      const rendered = marked.parse(md, { gfm: true, breaks: false }) as string;
      this.html.set(rendered);
      this.status.set('ready');
    } catch (err) {
      console.error('Failed to load changelog:', err);
      this.status.set('error');
    }
  }
}
