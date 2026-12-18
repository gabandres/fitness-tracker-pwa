/**
 * Privacy copy that must match what the code does (owner, 2026-12-18): the
 * coach and photo scan send data to Google Gemini, feedback carries the
 * account's email and ID, and no photo is ever stored.
 */
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';

const DICTS: [string, Record<string, string>][] = [['en', en], ['es-PR', esPR], ['pt-BR', ptBR]];

describe.each(DICTS)('%s', (_locale, dict) => {
  it('claims nowhere that no third party gets data', () => {
    const hits = Object.entries(dict).filter(([, v]) => /third part(y|ies)|a terceros|un tercero|para terceiros|a terceiros/i.test(v));
    expect(hits).toEqual([]);
  });

  it('the privacy lines name Google Gemini', () => {
    expect(dict['connected.privacyBody']).toContain('Google Gemini');
    expect(dict['connected.healthPrime.privacy']).toContain('Google Gemini');
  });

  it('feedback lists the email and ID it is sent with, and does not say "nothing else"', () => {
    const line = dict['feedback.privacy'];
    expect(line).toMatch(/email|correo|e-mail/);
    expect(line).toMatch(/\bID\b/);
    expect(line).toMatch(/iPhone/);
    expect(line).not.toMatch(/nothing else|nada más|mais nada/i);
  });

  it('account deletion names no photo', () => {
    expect(dict['settings.deleteConfirmBody']).not.toMatch(/photo|foto/i);
  });

  it('the Health lists differ by platform where the permissions do', () => {
    expect(dict['connected.healthPrime.reads']).toMatch(/steps|pasos|passos/);
    expect(dict['connected.healthPrime.readsAndroid']).not.toMatch(/steps|pasos|passos/);
    expect(dict['settings.healthSubAndroid']).not.toMatch(/steps|pasos|passos/);
    expect(dict['connected.healthPrime.writes']).not.toMatch(/workout|entrenamiento|treino/);
    expect(dict['connected.healthPrime.writesAndroid']).toMatch(/workout|entrenamiento|treino/);
  });
});
