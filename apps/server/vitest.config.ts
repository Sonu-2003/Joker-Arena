import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const engineSource = fileURLToPath(new URL('../../packages/engine/src/index.ts', import.meta.url));

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
  resolve: {
    alias: {
      '@jokers-table/engine': engineSource,
    },
  },
});
