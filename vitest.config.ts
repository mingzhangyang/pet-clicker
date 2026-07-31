import {
  cloudflareTest,
  readD1Migrations,
} from '@cloudflare/vitest-pool-workers';
import {defineConfig} from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    test: {
      include: ['test/**/*.test.ts'],
      // Running files in parallel intermittently fails to start a pool worker
      // ("socket hang up"), and vitest still reports the shortened run as
      // passing -- a green result with a whole file never executed. Serial file
      // execution costs a few seconds and makes the suite trustworthy.
      fileParallelism: false,
    },
    plugins: [
      cloudflareTest({
        wrangler: {
          configPath: './wrangler.test.jsonc',
        },
        miniflare: {
          bindings: {
            TURNSTILE_SECRET: 'test-only',
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
  };
});
