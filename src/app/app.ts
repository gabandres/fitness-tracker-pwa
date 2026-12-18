import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TranslationService } from './services/translation.service';
import { stripLangPrefix } from './i18n/locale-path';
import { CALC_VARIANT_PATH_RE, MACROS_PATH_RE, VS_PATH_RE } from './seo/seo-routes';
import { AdminGateComponent } from './components/admin-gate/admin-gate.component';
import { CalculatorComponent } from './components/calculator/calculator.component';
import { MacrosPageComponent } from './components/macros-page/macros-page.component';
import { FaqComponent } from './components/faq/faq.component';
import { VsPageComponent } from './components/vs-page/vs-page.component';
import { PublicProfileComponent } from './components/public-profile/public-profile.component';
import { TransformationsComponent } from './components/transformations/transformations.component';
import { PrivacyComponent } from './components/privacy/privacy.component';
import { TermsComponent } from './components/terms/terms.component';
import { ChangelogComponent } from './components/changelog/changelog.component';
import { StatusComponent } from './components/status/status.component';
import { LandingComponent } from './components/landing/landing.component';
import { AdminComponent } from './components/admin/admin.component';
import { NotFoundComponent } from './components/not-found/not-found.component';
import { RetiredComponent } from './components/retired/retired.component';
import { AuthActionComponent } from './components/auth-action/auth-action.component';
import { AuthService } from './services/auth.service';
import { applyThemeChoice, readStoredTheme } from './utils/theme';
import { AnalyticsService } from './services/analytics.service';
import { AdminService } from './services/admin.service';
import { DeferErrorComponent } from './components/ui/defer-error.component';
import { adminPreviewEnabled } from './components/admin/admin-preview';
import { SiteHeaderComponent } from './components/site/site-header.component';
import { SiteFooterComponent } from './components/site/site-footer.component';

/**
 * Every URL the shell answers. The logging app's routes (`/app`, `/history`,
 * `/trends`, `/body`, `/train`, `/onboarding`) collapse into `retired` —
 * ADR-0036 — so an installed PWA or an old email link lands on a page that
 * says where the app went, not on a 404.
 */
type Route =
  | 'privacy' | 'terms' | 'changelog' | 'status' | 'admin' | 'landing' | 'notFound'
  | 'calculator' | 'macros' | 'faq' | 'vs' | 'publicProfile' | 'transformations'
  | 'retired' | 'authAction';

/**
 * The web shell (ADR-0036): the public marketing/compliance pages, and one
 * signed-in surface, `/admin`. There is no `<router-outlet>` — the route is a
 * signal read off `location.pathname`, which is what `prerender-seo.mjs`
 * relies on to serve each page from the same `index.html`.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    DeferErrorComponent,
    AdminGateComponent,
    CalculatorComponent,
    MacrosPageComponent,
    FaqComponent,
    VsPageComponent,
    PublicProfileComponent,
    TransformationsComponent,
    PrivacyComponent,
    TermsComponent,
    ChangelogComponent,
    StatusComponent,
    LandingComponent,
    AdminComponent,
    NotFoundComponent,
    RetiredComponent,
    AuthActionComponent,
    TranslocoDirective,
    SiteHeaderComponent,
    SiteFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
    <a href="#main" class="skip-link">{{ t('app.skipToMain') }}</a>

    @if (isSite()) {
      <!-- The public site (2026-12 revamp, docs/ux/web-revamp-direction.md):
           one header, full-width pages that set their own column, one footer
           (or the prerendered static one — SiteFooterComponent decides). -->
      <app-site-header />
      <main id="main" class="s-main" tabindex="-1">
        @if (route() === 'landing') {
          @defer (on immediate) { <app-landing /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'calculator') {
          @defer (on immediate) { <app-calculator /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'macros') {
          @defer (on immediate) { <app-macros-page /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'faq') {
          @defer (on immediate) { <app-faq /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'vs') {
          @defer (on immediate) { <app-vs-page /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'publicProfile') {
          @defer (on immediate) { <app-public-profile /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'transformations') {
          @defer (on immediate) { <app-transformations /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'privacy') {
          @defer (on immediate) { <app-privacy /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'terms') {
          @defer (on immediate) { <app-terms /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'changelog') {
          @defer (on immediate) { <app-changelog /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'status') {
          @defer (on immediate) { <app-status /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else if (route() === 'retired') {
          @defer (on immediate) { <app-retired /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        } @else {
          @defer (on immediate) { <app-not-found /> }
          @placeholder { <div class="s-wrap s-loading" aria-hidden="true"><span class="s-spinner"></span></div> } @error { <app-defer-error /> }
        }
      </main>
      <app-site-footer />
    } @else {
    <main id="main" class="px-5 sm:px-8 md:px-12 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-5 pb-12"
      [class.min-h-screen]="!consoleOpen()" [hidden]="consoleOpen()">
      <div class="max-w-[560px] md:max-w-[1100px] mx-auto">

        @if (route() === 'authAction') {
          @defer { <app-auth-action /> }
          @placeholder { <div class="py-20 text-center caption">…</div> } @error { <app-defer-error /> }
        } @else if (route() === 'admin') {
          @if (!adminPreview && !auth.ready()) {
            <div class="py-20 text-center caption">…</div>
          } @else if (!adminPreview && !auth.isSignedIn()) {
            <!-- The only sign-in surface left on the web: "Admin" and one
                 Google button. AdminComponent handles signed-in-but-not-admin. -->
            <app-admin-gate />
          }
          <!-- Signed in (or dev preview): the console renders full-bleed
               below, outside this max-width column. -->
        }

        <footer class="mt-16">
          <hr style="border: none; border-top: 1px solid var(--v2-rule);" />
          <div class="mt-5 v2-caption text-center">
            @if (auth.user(); as u) {
              <span style="color: var(--v2-ink);">{{ u.email }}</span>
              &middot;
              <button type="button" (click)="signOut()" class="v2-link v2-link--muted" style="min-height: 44px; padding: 0 6px;">{{ t('verify.signOut') }}</button>
              &middot;
            }
            <a href="/privacy" style="color: var(--v2-ink-muted); text-decoration: underline; text-decoration-style: dotted; display: inline-flex; align-items: center; min-height: 44px; padding: 0 6px; vertical-align: middle;">{{ t('app.footer.privacy') }}</a>
            &middot;
            <a href="/terms" style="color: var(--v2-ink-muted); text-decoration: underline; text-decoration-style: dotted; display: inline-flex; align-items: center; min-height: 44px; padding: 0 6px; vertical-align: middle;">{{ t('app.footer.terms') }}</a>
            &middot;
            <a href="/status" style="color: var(--v2-ink-muted); text-decoration: underline; text-decoration-style: dotted; display: inline-flex; align-items: center; min-height: 44px; padding: 0 6px; vertical-align: middle;">{{ t('app.footer.status') }}</a>
            &middot;
            <a href="mailto:support&#64;ignia.fit" style="color: var(--v2-ink-muted); text-decoration: underline; text-decoration-style: dotted; display: inline-flex; align-items: center; min-height: 44px; padding: 0 6px; vertical-align: middle;">{{ t('app.footer.contact') }}</a>
            <!-- Open Food Facts is ODbL — attribution is a licence obligation,
                 and Apple 5.2.2 asks for proof of third-party data rights. -->
            <p class="v2-caption" style="margin-top: 8px; opacity: 0.75;">{{ t('app.footer.dataCredit') }}</p>
          </div>
        </footer>
      </div>
    </main>
    }

    @if (consoleOpen()) {
      @if (admin.impersonating()) {
        <!-- Impersonation banner: while an admin is signed in as another user
             the admin claim is on their own account, so the console is
             unreachable — this is the only way back. -->
        <div class="specimen px-4 py-2.5 flex items-center justify-between gap-3" role="status" aria-live="polite"
          style="border-color: var(--color-gold); background: color-mix(in srgb, var(--color-gold) 8%, transparent)">
          <div class="flex items-center gap-2 min-w-0">
            <span class="stamp-mark" style="border-color: var(--color-gold); color: var(--color-gold)">IMPERSONATING</span>
            <span class="caption text-xs truncate">signed in as {{ auth.user()?.email }}</span>
          </div>
          <button type="button" (click)="exitImpersonation()" [disabled]="exitingImpersonation()" class="tag-btn text-[11px] shrink-0">
            {{ exitingImpersonation() ? 'returning…' : 'exit impersonation' }}
          </button>
        </div>
      }
      @defer (on immediate) { <app-admin /> }
      @placeholder { <div class="py-20 text-center caption">…</div> } @error { <app-defer-error /> }
    }
    </ng-container>
  `,
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly admin = inject(AdminService);
  private readonly analytics = inject(AnalyticsService);
  private readonly translation = inject(TranslationService); // resolves locale on boot, updates <title>

  protected readonly route = signal<Route>(this.detectRoute());
  protected readonly exitingImpersonation = signal(false);
  /** Dev-only: `ng serve` + /admin?preview=1 renders the console on fixtures. */
  protected readonly adminPreview = adminPreviewEnabled();
  /** True while the admin console owns the viewport (the shell's <main> and footer hide). */
  /** Every route but the admin console and the auth-action card is the public
   *  site: new header/footer, `html[data-site]` tokens, system colour scheme. */
  protected readonly isSite = computed(() => this.route() !== 'admin' && this.route() !== 'authAction');
  protected readonly consoleOpen = computed(() => this.route() === 'admin' && (this.adminPreview || (this.auth.ready() && this.auth.isSignedIn())));

  private detectRoute(): Route {
    // The `/es` prefix on the indexed Spanish URLs is a locale marker, not
    // a route: `/es/calculator` is the same view as `/calculator`, and
    // TranslationService reads the same prefix to pick the language. Strip
    // it here so every match below stays written once.
    const path = stripLangPrefix(window.location.pathname.toLowerCase()).replace(/\/+$/, '') || '/';
    if (path === '/') return 'landing';
    if (path === '/privacy') return 'privacy';
    if (path === '/terms') return 'terms';
    if (path === '/changelog') return 'changelog';
    if (path === '/status') return 'status';
    if (path === '/admin') return 'admin';
    if (path === '/calculator') return 'calculator';
    // Programmatic SEO variants — same component, different intent + meta.
    // The patterns come from src/app/seo/seo-routes.ts, which is also what
    // prerender-seo.mjs generates the pages and the sitemap from, so a slug
    // added there is routable here without an edit. A URL that routes but is
    // not prerendered serves the shell's `canonical=https://ignia.fit/` and
    // self-declares as a homepage duplicate — that is the drift this shares
    // one table to prevent.
    if (CALC_VARIANT_PATH_RE.test(path)) return 'calculator';
    if (path === '/faq') return 'faq';
    if (VS_PATH_RE.test(path)) return 'vs';
    if (/^\/u\/[a-z0-9-]+$/.test(path)) return 'publicProfile';
    if (path === '/transformations') return 'transformations';
    if (MACROS_PATH_RE.test(path)) return 'macros';
    // The retired logging app (ADR-0036). `/app` is the installed PWA's
    // start_url and the target of every recap email's "Open your log"
    // button; the rest are its tabs. All of them get the "moved" page.
    // Firebase auth action links (verify email, password reset) — the
    // functions rewrite their path here so the landing is branded rather
    // than Firebase's stock OOB card (owner-flagged 2026-08-31).
    if (path === '/auth/action') return 'authAction';
    if (path === '/app' || path.startsWith('/app/')) return 'retired';
    if (/^\/(history|trends|body|train|onboarding)(\/.*)?$/.test(path)) return 'retired';
    return 'notFound';
  }

  /** Exit impersonation from the banner. Lives here (not in AdminComponent)
   *  because the admin cannot reach the panel while impersonating. */
  protected async exitImpersonation(): Promise<void> {
    if (this.exitingImpersonation()) return;
    this.exitingImpersonation.set(true);
    try {
      await this.admin.stopImpersonating();
      window.location.assign('/admin');
    } catch (err) {
      console.error('stopImpersonation failed', err);
      this.exitingImpersonation.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
  }

  constructor() {
    // v2 design-system token scope — drives the [data-ui="v2"] attribute
    // selectors in styles-v2.css.
    document.documentElement.setAttribute('data-ui', 'v2');

    // Browser back/forward re-syncs the route signal so the template
    // re-renders without a full page reload.
    window.addEventListener('popstate', () => this.route.set(this.detectRoute()));

    // One pageview per boot, for whenever Plausible is turned on. The web no
    // longer writes `usageEvents` — a shell visit is not an app open, and the
    // admin's own visits must not count as users (ADR-0036 decision 6).
    this.analytics.pageview();

    // The public site follows prefers-color-scheme in CSS alone
    // (styles-site.css, html[data-site]) so it never flashes; the stored
    // palette is applied only to the admin console and the auth-action card.
    if (this.isSite()) {
      document.documentElement.setAttribute('data-site', '');
    } else {
      applyThemeChoice(readStoredTheme());
      window.matchMedia('(prefers-color-scheme: dark)')
        .addEventListener('change', () => {
          if (readStoredTheme() === 'auto') applyThemeChoice('auto');
        });
    }

    // Per-route document.title. The landing and /transformations repeat
    // their prerendered <head> title here (a null key would reset it to the
    // bare "Ignia"); calculator, macros, vs and FAQ set theirs in-component.
    effect(() => {
      const r = this.route();
      const key =
        r === 'privacy' ? 'privacy.pageTitle' :
        r === 'terms' ? 'terms.pageTitle' :
        r === 'notFound' ? 'notFound.pageTitle' :
        r === 'changelog' ? 'changelog.pageTitle' :
        r === 'status' ? 'status.pageTitle' :
        r === 'retired' ? 'retired.pageTitle' :
        r === 'landing' ? 'home.pageTitle' :
        r === 'transformations' ? 'transformations.pageTitle' :
        null;
      this.translation.setTitleKey(key);
      if (r === 'admin') document.title = 'Admin — Ignia';
    });
  }
}
