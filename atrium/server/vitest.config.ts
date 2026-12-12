import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const sdk = (file: string) => fileURLToPath(new URL(`../../protocol/sdk/typescript/src/${file}`, import.meta.url));

export default defineConfig({
  // Tests run against the SDK's and the conformance suite's source, so a change there needs no build first.
  resolve: {
    alias: [
      { find: /^@entente\/sdk\/rules$/, replacement: sdk('rules.ts') },
      { find: /^@entente\/sdk$/, replacement: sdk('index.ts') },
      { find: /^@entente\/conformance$/, replacement: fileURLToPath(new URL('../../protocol/conformance/src/index.ts', import.meta.url)) },
    ],
  },
  test: { include: ['test/**/*.test.ts'], testTimeout: 20000 },
});
