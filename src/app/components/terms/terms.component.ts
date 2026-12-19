import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LegalPageComponent } from '../legal/legal-page.component';

/** `/terms`: the text lives in `terms.sections` (i18n). */
@Component({
  selector: 'app-terms',
  standalone: true,
  imports: [LegalPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-legal-page page="terms" />`,
})
export class TermsComponent {}
