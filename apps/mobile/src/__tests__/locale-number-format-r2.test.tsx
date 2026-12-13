/**
 * UX round 2, X-ignia-04: pt-BR printed body weight, training volume and the
 * big count-up numbers with English separators ("179.8 lb", "30,735 lb",
 * "2,731 kcal") beside text the app formats the Brazilian way ("2.607 kcal").
 */
import { render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { formatBodyWeight, formatLoad, getNumberLocale, setNumberLocale } from '@macrolog/core';
import { numberSeparators } from '@/lib/date-format';

let mockLocale: string | undefined = 'pt-BR';
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { preferredLocale: mockLocale } }) }));

import { I18nProvider } from '@/i18n';

afterEach(() => setNumberLocale('en-US'));

describe('number separators come from the formatted string', () => {
  it('pt-BR groups with a dot and decimals with a comma', () => {
    expect(numberSeparators('pt-BR')).toEqual({ group: '.', decimal: ',' });
  });

  it('en and es-PR keep the comma group and the decimal point', () => {
    expect(numberSeparators('en')).toEqual({ group: ',', decimal: '.' });
    expect(numberSeparators('es-PR')).toEqual({ group: ',', decimal: '.' });
  });
});

describe('the app locale reaches the core formatters', () => {
  it('I18nProvider sets pt-BR, so weights and loads read the Brazilian way', async () => {
    mockLocale = 'pt-BR';
    await render(
      <I18nProvider>
        <Text>x</Text>
      </I18nProvider>,
    );
    expect(getNumberLocale()).toBe('pt-BR');
    expect(formatBodyWeight(179.8, 'us')).toBe('179,8 lb');
    expect(formatLoad(30735, 'us', 0)).toBe('30.735 lb');
  });

  it('English keeps "179.8 lb" and "30,735 lb"', async () => {
    mockLocale = 'en';
    await render(
      <I18nProvider>
        <Text>x</Text>
      </I18nProvider>,
    );
    expect(formatBodyWeight(179.8, 'us')).toBe('179.8 lb');
    expect(formatLoad(30735, 'us', 0)).toBe('30,735 lb');
  });
});
