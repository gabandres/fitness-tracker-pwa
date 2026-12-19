import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LegalPageComponent } from '../legal/legal-page.component';

/** `/privacy`: the policy text lives in `privacy.sections` (i18n). The page
 *  Apple App Review and Google Play's delete-account field point at; the
 *  delete steps are the `delete` section, anchor `/privacy#delete`. */
@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [LegalPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-legal-page page="privacy" />`,
})
export class PrivacyComponent {}
