import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  // Each test starts its own app with its own data folder.
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
});
