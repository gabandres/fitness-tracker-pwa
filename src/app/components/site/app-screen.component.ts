import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../services/translation.service';
import { SCREENS, ScreenId, ScreenLocale, ScreenTheme, screenSrcset } from './screens';

/**
 * A real app capture in a CSS device frame. Picks the capture in the page's
 * language, and — with a `<source media="(prefers-color-scheme: dark)">`, no
 * JavaScript — the dark capture for dark-mode visitors when one exists.
 */
@Component({
  selector: 'app-screen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="s-device" [class.s-device--cropped]="cropTop() > 0" [style.--s-device-ar]="ratio()" style="margin: 0">
      <div class="s-device__screen">
        @if (pick(); as p) {
          <picture>
            @if (p.dark && p.light) {
              <source type="image/avif" media="(prefers-color-scheme: dark)" [attr.srcset]="set(p.dark, 'avif')" [attr.sizes]="sizes()" />
              <source type="image/webp" media="(prefers-color-scheme: dark)" [attr.srcset]="set(p.dark, 'webp')" [attr.sizes]="sizes()" />
            }
            <source type="image/avif" [attr.srcset]="set(p.base, 'avif')" [attr.sizes]="sizes()" />
            <img [src]="'/screens/' + screen() + '-' + p.base + '-390.webp'" [attr.srcset]="set(p.base, 'webp')" [attr.sizes]="sizes()"
              [width]="p.w" [height]="p.h" [alt]="alt()"
              [attr.loading]="priority() ? 'eager' : 'lazy'" [attr.fetchpriority]="priority() ? 'high' : null" decoding="async" />
          </picture>
        } @else {
          <div class="s-device__empty" role="img" [attr.aria-label]="alt()">
            <img src="/icons/icon-128x128.png" width="64" height="64" alt="" loading="lazy" />
          </div>
        }
      </div>
    </figure>
  `,
})
export class AppScreenComponent {
  private readonly i18n = inject(TranslationService);
  readonly screen = input.required<ScreenId>();
  readonly alt = input.required<string>();
  readonly priority = input(false);
  /** CSS `sizes` for the 390/780 srcset; defaults to the frame's max width. */
  readonly sizes = input('(max-width: 600px) 60vw, 300px');
  /** CSS px (of the 390-wide capture) to leave off the top: the frame gets
   *  shorter and the capture is anchored to its bottom. Nothing in the
   *  capture is edited; the top is simply out of frame. Used by the hero's
   *  Today shot so its date row never shows a stale day (owner, 2026-12-18). */
  readonly cropTop = input(0);

  private readonly locale = computed<ScreenLocale>(() => (this.i18n.language() === 'es-PR' ? 'es' : 'en'));

  /** The variant to show by default (light, else dark), the dark one for the
   *  media source, in this locale or else in English. */
  protected readonly pick = computed(() => {
    const entry = SCREENS[this.screen()];
    if (!entry) return null;
    const has = (l: ScreenLocale, t: ScreenTheme) => entry.variants.includes(`${l}-${t}`);
    const loc: ScreenLocale = has(this.locale(), 'light') || has(this.locale(), 'dark') ? this.locale() : 'en';
    const light = has(loc, 'light') ? `${loc}-light` : null;
    const dark = has(loc, 'dark') ? `${loc}-dark` : null;
    const base = light ?? dark;
    if (!base) return null;
    return { base, light, dark, w: entry.size.w, h: entry.size.h };
  });

  protected readonly ratio = computed(() => {
    const entry = SCREENS[this.screen()];
    if (!entry) return null;
    const { w, h } = entry.size;
    if (!this.cropTop()) return `${w} / ${h}`;
    // The frame pads its screen by 3.2 % of its width on every side, so the
    // frame's ratio is not the screen's: without this, ~22 px more of the top
    // than asked for stays in view (the date row did, W2).
    const pad = 0.064;
    return `${w} / ${((h - this.cropTop()) * (1 - pad) + w * pad).toFixed(1)}`;
  });

  protected set(variant: string, ext: 'avif' | 'webp'): string {
    return screenSrcset(this.screen(), variant, ext);
  }
}
