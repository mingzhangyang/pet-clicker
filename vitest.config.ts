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
