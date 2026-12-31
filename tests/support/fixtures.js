// Shared fixtures:
//  - every test fails on uncaught page errors or console.error (unless it opts
//    out with test.use({allowConsoleErrors: true}))
//  - third-party hosts (Google Fonts, the ionicons CDN) are blocked, so tests
//    never depend on the network; errors caused by blocking them are ignored
//  - contact form submissions are intercepted and recorded, never sent
const base = require('@playwright/test');

const THIRD_PARTY = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com)\//;

const test = base.test.extend({
  allowConsoleErrors: [false, {option: true}],

  blockThirdParty: [
    async ({context}, use) => {
      const blocked = [];
      await context.route(THIRD_PARTY, async (route) => {
        blocked.push(route.request().url());
        await route.abort();
      });
      await use(blocked);
    },
    {auto: true},
  ],

  // Records every POST the page makes. By default it answers 200 with JSON,
  // like Formspree; a test can change the answer with formPosts.respond().
  formPosts: [
    async ({page}, use) => {
      const posts = [];
      let respond = (route) => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"ok":true}',
      });
      await page.route('**/*', async (route) => {
        const req = route.request();
        if (req.method() !== 'POST') {
          await route.fallback();
          return;
        }
        posts.push({
          url: req.url(),
          headers: req.headers(),
          body: (req.postDataBuffer() || Buffer.alloc(0)).toString('utf8'),
        });
        await respond(route);
      });
      posts.respond = (fn) => {
        respond = fn;
      };
      await use(posts);
    },
    {auto: true},
  ],

  consoleErrors: [
    async ({page, allowConsoleErrors}, use) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => {
        if (m.type() !== 'error') {
          return;
        }
        // A blocked third-party request logs "Failed to load resource".
        if (THIRD_PARTY.test(m.location().url || '')) {
          return;
        }
        errors.push('console.error: ' + m.text());
      });
      await use(errors);
      if (!allowConsoleErrors) {
        base.expect(errors, 'no page errors or console errors').toEqual([]);
      }
    },
    {auto: true},
  ],
});

/**
 * Mark the current test as a known, reported bug. The test is expected to fail
 * until the bug is fixed. When it starts succeeding, Playwright reports it so
 * the marker can be removed.
 */
function knownBug(issue) {
  test.info().annotations.push({
    type: 'issue',
    description: `https://github.com/gvatsal60/portfolio/issues/${issue}`,
  });
  test.fail();
}

module.exports = {test, expect: base.expect, knownBug, THIRD_PARTY};
