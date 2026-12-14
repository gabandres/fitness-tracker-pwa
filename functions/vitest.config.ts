import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// `src/_core/` is a build-time copy of packages/core (scripts/vendor-core.mjs,
// git-ignored). Specs resolve it to the canonical source instead, so they run
// on a fresh checkout and always test what the copy will be made from.
const CORE_SRC = fileURLToPath(new URL('../packages/core/src/', import.meta.url)).replace(/\\/g, '/');

// Rules-unit-testing drives the Firestore emulator; no jsdom needed.
export default defineConfig({
  resolve: {
    alias: [{ find: /^(?:\.\.?\/)+(?:src\/)?_core\//, replacement: CORE_SRC }],
  },
  test: {
    include: ['test/**/*.spec.ts'],
    // 60 s since 2026-11-19: on the ARM Windows PC the first emulator call of a
    // file takes 6–9 s, and 9 hook / first-test timeouts failed a suite whose
    // 1,309 tests all pass once given the time.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    globals: false,
  },
});
