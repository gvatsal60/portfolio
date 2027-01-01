// Playwright configuration for the end-to-end tests in tests/.
// The site is served by serve.py (the same server as `make serve`), which
// renders src/ the way the GitHub Pages (Jekyll) build does.
const {defineConfig, devices} = require('@playwright/test');
const {execFileSync} = require('node:child_process');

// Each run gets its own free port, unless TEST_PORT is set. The port is stored
// in the environment so the worker processes (which reload this file) agree.
if (!process.env.TEST_PORT) {
  process.env.TEST_PORT = execFileSync(process.execPath, [
    '-e',
    'const s=require("net").createServer().listen(0,"127.0.0.1",' +
        '()=>{process.stdout.write(String(s.address().port));s.close();});',
  ]).toString();
}
const PORT = Number(process.env.TEST_PORT);

// Optional: use a locally installed Chromium instead of the bundled one.
const launchOptions = {
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
};

module.exports = defineConfig({
  testDir: 'tests',
  // Per-run folder, so overlapping runs do not delete each other's results.
  outputDir: `tests/results/run-${PORT}`,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', {outputFolder: 'tests/report', open: 'never'}],
  ],
  timeout: 45000,
  expect: {timeout: 8000},
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  // Every spec runs on both layouts: the sidebar, navbar and form change
  // between phone and desktop widths.
  projects: [
    {
      name: 'desktop',
      use: {...devices['Desktop Chrome'], viewport: {width: 1300, height: 900},
        launchOptions},
    },
    {name: 'mobile', use: {...devices['Pixel 7'], launchOptions}},
  ],
  webServer: {
    command: 'python3 serve.py',
    // Set every serve.py setting, so values exported in the developer's shell
    // (Playwright passes its environment on) cannot change what is served.
    env: {
      HOST: '127.0.0.1',
      PORT: String(PORT),
      SRC_DIR: require('node:path').join(__dirname, 'src'),
      ALLOWED_HOSTS: '127.0.0.1,localhost,::1',
    },
    url: `http://127.0.0.1:${PORT}/`,
    // serve.py logs every request to stderr; keep the test output readable.
    stderr: 'ignore',
    // Always start this checkout's own server; never test a stale one.
    reuseExistingServer: false,
  },
});
