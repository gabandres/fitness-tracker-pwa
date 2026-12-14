import { describe, expect, it } from 'vitest';
import {
  CLOUD_EXPORT_DEFAULTS,
  EMPTY_RUN_STATE,
  EXPORT_LATEST_NAME,
  FAILURE_NOTICE_DAYS,
  MAX_SCHEDULED_RUNS_PER_DATE,
  addDaysToKey,
  addToLedger,
  csvToJsonRows,
  currentFailure,
  exportFileNames,
  isRetryableStatus,
  localDateKey,
  markAttempt,
  nextRunAt,
  normalizeCloudExportSettings,
  normalizeFolderPath,
  parseRetryAfter,
  recordRunOutcome,
  retryDelayMs,
  runDue,
  selectRetentionDeletes,
  zonedInstant,
  type CloudExportRunState,
  type CloudExportSettings,
  type ExportLedgerEntry,
} from './cloud-export';
import { buildCsv } from './csv-export';
import { exportDataFromDocs, type ExportDocs } from './export-dataset';

const settings = (over: Partial<CloudExportSettings> = {}): CloudExportSettings => ({
  ...CLOUD_EXPORT_DEFAULTS,
  timeZone: 'America/New_York',
  enabled: true,
  ...over,
});
const iso = (d: Date | null) => d?.toISOString();
const HOUR = 3_600_000;

/** Every hourly tick (on the UTC hour, like the dispatcher) from `fromIso`
 *  for `hours`, running whatever is due and succeeding. The date keys run. */
function simulate(s: CloudExportSettings, fromIso: string, hours: number, fail = () => false): { runs: string[]; state: CloudExportRunState } {
  const start = Date.parse(fromIso);
  // The local date the simulation starts in counts as already exported.
  let state: CloudExportRunState = { ...EMPTY_RUN_STATE, lastSuccessDate: localDateKey(start, s.timeZone) };
  const runs: string[] = [];
  for (let h = 0; h < hours; h++) {
    const now = new Date(start + h * HOUR);
    const check = runDue(now, s, state);
    if (!check.due) continue;
    state = markAttempt(state, check.dateKey);
    runs.push(check.dateKey);
    state = recordRunOutcome(state, fail() ? { ok: false, code: 'network' } : { ok: true }, check.dateKey, now.getTime()).state;
  }
  return { runs, state };
}

describe('zonedInstant / localDateKey', () => {
  it('America/New_York spring-forward 2026-03-08: a 02:30 that never happens runs at 03:30 EDT', () => {
    expect(iso(zonedInstant('2026-03-08', '02:30', 'America/New_York'))).toBe('2026-03-08T07:30:00.000Z');
    // The days around it read their own offset.
    expect(iso(zonedInstant('2026-03-07', '02:30', 'America/New_York'))).toBe('2026-03-07T07:30:00.000Z');
    expect(iso(zonedInstant('2026-03-09', '02:30', 'America/New_York'))).toBe('2026-03-09T06:30:00.000Z');
  });

  it('America/New_York fall-back 2026-11-01: a 01:30 that happens twice is the first one', () => {
    expect(iso(zonedInstant('2026-11-01', '01:30', 'America/New_York'))).toBe('2026-11-01T05:30:00.000Z');
    expect(iso(zonedInstant('2026-11-02', '01:30', 'America/New_York'))).toBe('2026-11-02T06:30:00.000Z');
  });

  it('America/Puerto_Rico has no DST: 03:00 is 07:00Z in March and November alike', () => {
    for (const d of ['2026-03-08', '2026-07-01', '2026-11-01', '2026-12-14']) {
      expect(iso(zonedInstant(d, '03:00', 'America/Puerto_Rico'))).toBe(`${d}T07:00:00.000Z`);
    }
  });

  it('+14 (Pacific/Kiritimati) and +13 (Pacific/Auckland, NZDT): the local day starts the UTC day before', () => {
    expect(iso(zonedInstant('2026-06-15', '03:00', 'Pacific/Kiritimati'))).toBe('2026-06-14T13:00:00.000Z');
    expect(localDateKey(new Date('2026-06-14T13:00:00Z'), 'Pacific/Kiritimati')).toBe('2026-06-15');
    expect(iso(zonedInstant('2026-12-15', '03:00', 'Pacific/Auckland'))).toBe('2026-12-14T14:00:00.000Z');
    expect(localDateKey(new Date('2026-12-14T14:00:00Z'), 'Pacific/Auckland')).toBe('2026-12-15');
  });

  it('a negative offset crossing UTC midnight keeps the LOCAL date', () => {
    // 22:00 PDT on the 15th is 05:00Z on the 16th.
    expect(iso(zonedInstant('2026-06-15', '22:00', 'America/Los_Angeles'))).toBe('2026-06-16T05:00:00.000Z');
    expect(localDateKey(new Date('2026-06-16T05:00:00Z'), 'America/Los_Angeles')).toBe('2026-06-15');
    // -11: 20:00 on the 15th is 07:00Z on the 16th.
    expect(iso(zonedInstant('2026-06-15', '20:00', 'Pacific/Pago_Pago'))).toBe('2026-06-16T07:00:00.000Z');
  });

  it('addDaysToKey crosses months and leap days', () => {
    expect(addDaysToKey('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToKey('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('runDue / nextRunAt across DST', () => {
  it('spring-forward: the 02:30 schedule runs once, on the first tick after 03:30 EDT', () => {
    const s = settings({ localTime: '02:30' });
    expect(runDue(new Date('2026-03-08T07:00:00Z'), s, EMPTY_RUN_STATE).due).toBe(false);
    expect(runDue(new Date('2026-03-08T08:00:00Z'), s, EMPTY_RUN_STATE)).toMatchObject({ due: true, dateKey: '2026-03-08' });
    const { runs } = simulate(s, '2026-03-07T00:00:00Z', 72);
    expect(runs).toEqual(['2026-03-07', '2026-03-08', '2026-03-09']);
  });

  it('fall-back: the 01:30 schedule runs ONCE although 01:30 happens twice', () => {
    const s = settings({ localTime: '01:30' });
    const { runs } = simulate(s, '2026-10-31T00:00:00Z', 72);
    expect(runs).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
    // A tick during the second 01:30 (06:30Z = 01:30 EST) after the first ran is not due.
    const after = recordRunOutcome(EMPTY_RUN_STATE, { ok: true }, '2026-11-01', Date.parse('2026-11-01T06:00:00Z')).state;
    expect(runDue(new Date('2026-11-01T06:45:00Z'), s, after).due).toBe(false);
  });

  it('a non-DST zone runs once per date at the same UTC hour', () => {
    const { runs } = simulate(settings({ timeZone: 'America/Puerto_Rico' }), '2026-11-01T00:00:00Z', 48);
    expect(runs).toEqual(['2026-11-01', '2026-11-02']);
  });

  it('+14 and a -7 zone crossing UTC midnight each run once per LOCAL date', () => {
    expect(simulate(settings({ timeZone: 'Pacific/Kiritimati' }), '2026-06-14T00:00:00Z', 48).runs).toEqual([
      '2026-06-15',
      '2026-06-16',
    ]);
    expect(simulate(settings({ timeZone: 'America/Los_Angeles', localTime: '22:00' }), '2026-06-15T00:00:00Z', 60).runs).toEqual([
      '2026-06-15',
      '2026-06-16',
    ]);
  });

  it('nextRunAt: today before the time, now when due, tomorrow once done, null when off', () => {
    const s = settings({ timeZone: 'America/Puerto_Rico' });
    expect(iso(nextRunAt(new Date('2026-12-14T05:00:00Z'), s, EMPTY_RUN_STATE))).toBe('2026-12-14T07:00:00.000Z');
    const now = new Date('2026-12-14T09:00:00Z');
    expect(nextRunAt(now, s, EMPTY_RUN_STATE)).toBe(now);
    const done = recordRunOutcome(EMPTY_RUN_STATE, { ok: true }, '2026-12-14', now.getTime()).state;
    expect(iso(nextRunAt(now, s, done))).toBe('2026-12-15T07:00:00.000Z');
    expect(nextRunAt(now, { ...s, enabled: false }, EMPTY_RUN_STATE)).toBeNull();
    // Spring-forward day: tomorrow's 02:30 in New York is the gap's 03:30 EDT.
    const ny = settings({ localTime: '02:30' });
    const doneMar7 = recordRunOutcome(EMPTY_RUN_STATE, { ok: true }, '2026-03-07', 0).state;
    expect(iso(nextRunAt(new Date('2026-03-07T12:00:00Z'), ny, doneMar7))).toBe('2026-03-08T07:30:00.000Z');
  });
});

describe('idempotency per local date', () => {
  const s = settings({ timeZone: 'America/Puerto_Rico' });
  const t1 = new Date('2026-12-14T08:00:00Z');
  const t2 = new Date('2026-12-14T09:00:00Z');

  it('a second tick the same local date does nothing after a success', () => {
    const check = runDue(t1, s, EMPTY_RUN_STATE);
    expect(check).toMatchObject({ due: true, dateKey: '2026-12-14' });
    const state = recordRunOutcome(markAttempt(EMPTY_RUN_STATE, check.dateKey), { ok: true }, check.dateKey, t1.getTime()).state;
    expect(runDue(t2, s, state).due).toBe(false);
  });

  it('after a failure the next tick retries, up to the per-date cap', () => {
    let state = { ...EMPTY_RUN_STATE };
    for (let i = 0; i < MAX_SCHEDULED_RUNS_PER_DATE; i++) {
      const now = new Date(t1.getTime() + i * HOUR);
      expect(runDue(now, s, state).due).toBe(true);
      state = recordRunOutcome(markAttempt(state, '2026-12-14'), { ok: false, code: 'network' }, '2026-12-14', now.getTime()).state;
    }
    expect(runDue(new Date(t1.getTime() + 10 * HOUR), s, state).due).toBe(false);
    // The next local date starts a fresh count.
    expect(runDue(new Date('2026-12-15T08:00:00Z'), s, state)).toMatchObject({ due: true, dateKey: '2026-12-15' });
  });

  it('a success dated later (zone changed westward) still counts as done', () => {
    const state = recordRunOutcome(EMPTY_RUN_STATE, { ok: true }, '2026-12-15', 0).state;
    expect(runDue(new Date('2026-12-15T05:00:00Z'), settings({ timeZone: 'Pacific/Pago_Pago' }), state).due).toBe(false);
  });

  it('nothing is due while disabled', () => {
    expect(runDue(t1, { ...s, enabled: false }, EMPTY_RUN_STATE).due).toBe(false);
  });
});

describe('retries', () => {
  it('1 s / 4 s / 16 s, then stop', () => {
    expect([0, 1, 2, 3].map((i) => retryDelayMs(i))).toEqual([1000, 4000, 16000, null]);
  });
  it('honours Retry-After (seconds or a date) up to a minute', () => {
    expect(retryDelayMs(0, '5')).toBe(5000);
    expect(retryDelayMs(2, '0')).toBe(0);
    expect(retryDelayMs(0, '120')).toBeNull();
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect(parseRetryAfter('Mon, 14 Dec 2026 00:00:30 GMT', now)).toBe(30_000);
    expect(retryDelayMs(3, '1')).toBeNull();
  });
  it('retries 429 and 5xx only', () => {
    expect([429, 500, 503, 599].every(isRetryableStatus)).toBe(true);
    expect([400, 401, 403, 404, 409, 200].some(isRetryableStatus)).toBe(false);
  });
});

describe('failure notice', () => {
  const fail = (s: CloudExportRunState, date: string) => recordRunOutcome(s, { ok: false, code: 'provider-unavailable' }, date, 0);

  it('fires exactly when the second consecutive DATE fails — never per retry', () => {
    let s = { ...EMPTY_RUN_STATE };
    const notices: (string | null)[] = [];
    for (const date of ['2026-12-01', '2026-12-01', '2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03']) {
      const r = fail(s, date);
      notices.push(r.notice);
      s = r.state;
    }
    expect(FAILURE_NOTICE_DAYS).toBe(2);
    expect(notices).toEqual([null, null, null, 'failure-streak', null, null]);
    expect(s.consecutiveFailedDays).toBe(3);
    expect(s.consecutiveFailures).toBe(6);
    expect(s.lastError).toBe('provider-unavailable');
  });

  it('a success resets the streak and re-arms the notice', () => {
    let s = fail(fail(EMPTY_RUN_STATE, '2026-12-01').state, '2026-12-02').state;
    s = recordRunOutcome(s, { ok: true }, '2026-12-03', 1).state;
    expect(s).toMatchObject({ consecutiveFailedDays: 0, consecutiveFailures: 0, failureNotified: false, lastSuccessDate: '2026-12-03' });
    expect(fail(s, '2026-12-04').notice).toBeNull();
    expect(fail(fail(s, '2026-12-04').state, '2026-12-05').notice).toBe('failure-streak');
  });

  it('a failed day followed by a success the same day is not a failed day', () => {
    let s = fail(EMPTY_RUN_STATE, '2026-12-01').state;
    s = recordRunOutcome(s, { ok: true }, '2026-12-01', 1).state;
    expect(fail(s, '2026-12-02').notice).toBeNull();
  });

  it('a lost grant notices `disconnected`', () => {
    expect(recordRunOutcome(EMPTY_RUN_STATE, { ok: false, code: 'disconnected' }, '2026-12-01', 0).notice).toBe('disconnected');
  });

  it('currentFailure shows a failure only when newer than the last success', () => {
    expect(currentFailure({ lastSuccessAt: 5, lastFailureAt: 4, lastError: 'network' })).toBeNull();
    expect(currentFailure({ lastSuccessAt: 3, lastFailureAt: 4, lastError: 'network' })).toBe('network');
    expect(currentFailure({ lastFailureAt: 4, lastError: 'network' })).toBe('network');
  });
});

describe('files and retention', () => {
  it('names the dated, latest and JSON files by the run\'s local date', () => {
    expect(exportFileNames('2026-12-14', false)).toEqual({
      dated: 'ignia-export-2026-12-14.csv',
      latest: 'ignia-export-latest.csv',
      json: null,
    });
    expect(exportFileNames('2026-12-14', true).json).toBe('ignia-export-2026-12-14.json');
  });

  const entry = (dateKey: string, ext = 'csv', itemId = `id-${dateKey}-${ext}`): ExportLedgerEntry => ({
    itemId,
    name: `ignia-export-${dateKey}.${ext}`,
    dateKey,
    createdAt: Date.parse(`${dateKey}T07:00:00Z`),
  });

  it('keeps the N newest dates of Ignia-created files and deletes the rest', () => {
    const dates = Array.from({ length: 35 }, (_, i) => addDaysToKey('2026-11-01', i));
    const ledger: ExportLedgerEntry[] = [
      ...dates.map((d) => entry(d)),
      ...dates.slice(0, 3).map((d) => entry(d, 'json')),
      { itemId: 'latest-id', name: EXPORT_LATEST_NAME, dateKey: '2026-11-01', createdAt: 0 },
    ];
    const del = selectRetentionDeletes(ledger, 30);
    expect(del.map((e) => e.itemId).sort()).toEqual(
      [...dates.slice(0, 5).map((d) => `id-${d}-csv`), ...dates.slice(0, 3).map((d) => `id-${d}-json`)].sort(),
    );
    expect(del.some((e) => e.itemId === 'latest-id')).toBe(false);
  });

  it('never selects -latest, a name that does not match its date, or an empty id', () => {
    const ledger: ExportLedgerEntry[] = [
      { itemId: 'latest', name: 'ignia-export-latest.csv', dateKey: '2026-01-01', createdAt: 0 },
      { itemId: 'renamed', name: 'my-notes.csv', dateKey: '2026-01-01', createdAt: 0 },
      { itemId: 'mismatch', name: 'ignia-export-2026-01-02.csv', dateKey: '2026-01-01', createdAt: 0 },
      { itemId: '', name: 'ignia-export-2026-01-03.csv', dateKey: '2026-01-03', createdAt: 0 },
      entry('2026-12-01'),
      entry('2026-12-02'),
    ];
    expect(selectRetentionDeletes(ledger, 1).map((e) => e.itemId)).toEqual(['id-2026-12-01-csv']);
  });

  it('clamps keep to 1–365 and dedupes the ledger by item id', () => {
    const ledger = [entry('2026-12-01'), entry('2026-12-02')];
    expect(selectRetentionDeletes(ledger, 0)).toHaveLength(1);
    expect(selectRetentionDeletes(ledger, 9999)).toHaveLength(0);
    const again = addToLedger(ledger, { ...entry('2026-12-02'), createdAt: 99 });
    expect(again).toHaveLength(2);
    expect(again.find((e) => e.dateKey === '2026-12-02')?.createdAt).toBe(99);
  });
});

describe('settings', () => {
  it('normalizes a typed folder path, refusing what OneDrive cannot hold', () => {
    expect(normalizeFolderPath(' /Family\\Health/ Gabriel /Ignia Exports/ ')).toBe('Family/Health/Gabriel/Ignia Exports');
    expect(normalizeFolderPath('a/../b')).toBeNull();
    expect(normalizeFolderPath('a:b')).toBeNull();
    expect(normalizeFolderPath('dots.')).toBeNull();
    expect(normalizeFolderPath('///')).toBeNull();
    expect(normalizeFolderPath('x'.repeat(401))).toBeNull();
  });

  it('fills every bad field with its default on its own', () => {
    const s = normalizeCloudExportSettings(
      { enabled: true, provider: 'box', folderPath: '..', localTime: '25:00', timeZone: 'Mars/Base', keep: 1000, jsonTwin: 'yes' },
      'America/Puerto_Rico',
    );
    expect(s).toEqual({
      enabled: true,
      provider: 'onedrive',
      folderPath: 'Ignia Exports',
      localTime: '03:00',
      timeZone: 'America/Puerto_Rico',
      keep: 365,
      jsonTwin: false,
    });
    expect(normalizeCloudExportSettings(undefined, 'Nope/Zone').timeZone).toBe('UTC');
  });
});

describe('the JSON twin and the server-side dataset', () => {
  it('turns the CSV into one object per row, quotes and BOM handled', () => {
    const rows = csvToJsonRows('﻿type,label,notes\r\nmeal,"Rice, beans","said ""hi"""\nweight,,\n');
    expect(rows).toEqual([{ type: 'meal', label: 'Rice, beans', notes: 'said "hi"' }, { type: 'weight' }]);
  });

  it('builds the same CSV input from raw documents with duck-typed Timestamps', () => {
    const ts = (isoAt: string) => ({ toDate: () => new Date(isoAt) });
    const empty: ExportDocs = {
      logs: [],
      measurements: [],
      dailyWeights: [],
      dailyWater: [],
      dailySleep: [],
      workoutSessions: [],
      fasts: [],
      templates: [],
      exercises: [],
      dailyTargets: [],
      templateDrafts: [],
      dailyHunger: [],
      dailyLogged: [],
      dailyActivity: [],
    };
    const data = exportDataFromDocs(
      {
        ...empty,
        logs: [{ id: 'l1', data: { mealLabel: 'Oats', calories: 300, protein: 10, timestamp: ts('2026-12-14T12:00:00Z') } }],
        dailyWeights: [{ id: '2026-12-14', data: { weight: 180 } }],
        fasts: [{ id: 'f1', data: { startedAt: ts('2026-12-13T20:00:00Z'), endedAt: ts('2026-12-14T12:00:00Z'), source: 'timer' } }],
      },
      { unitSystem: 'us' },
      new Date('2026-12-14T13:00:00Z'),
    );
    expect(data.fasts?.[0]).toMatchObject({ id: 'f1', source: 'timer' });
    expect(data.fasts?.[0].endedAt.toISOString()).toBe('2026-12-14T12:00:00.000Z');
    expect(data.rowCount).toBe(2);
    const csv = buildCsv(data);
    expect(csv).toMatch(/\nmeal,/);
    expect(csv).toMatch(/Oats/);
    expect(csv).toMatch(/\nweight,/);
  });
});
