// The page should degrade gracefully when parts of it are unavailable.
const {test, expect} = require('./support/fixtures');
const {openSite, showPage, showContacts, fillContact} =
    require('./support/helpers');

/** True when `url` is served from exactly `host`. */
const isHost = (url, host) => new URL(url).hostname === host;

test.describe('without JavaScript', () => {
  test.use({javaScriptEnabled: false});

  test('the About page is shown and readable', async ({page}) => {
    await page.goto('/');
    await expect(page.locator('article[data-page="about"]')).toBeVisible();
    await expect(page.getByRole('heading', {name: 'About Me'})).toBeVisible();
    await expect(page.locator('.service-item')).toHaveCount(4);
  });

  test('the other pages are hidden, not broken', async ({page}) => {
    await page.goto('/');
    await expect(page.locator('article[data-page="resume"]')).toBeHidden();
    await expect(page.locator('article[data-page="contact"]')).toBeHidden();
  });
});

test.describe('without the icon library', () => {
  // The fixtures always block unpkg.com, so these run without ionicons.
  test('buttons and links keep their names', async ({page, blockThirdParty}) => {
    await openSite(page);
    expect(blockThirdParty.some((u) => isHost(u, 'unpkg.com') &&
        new URL(u).pathname.startsWith('/ionicons@'))).toBe(true);
    await showContacts(page);
    for (const name of ['LinkedIn', 'GitHub', 'Stack Overflow']) {
      await expect(page.getByRole('link', {name, exact: true})).toHaveCount(1);
    }
    await showPage(page, 'contact');
    await expect(page.getByRole('button', {name: 'Send Message'}))
        .toBeVisible();
  });

  test('the form still works', async ({page, formPosts}) => {
    await openSite(page);
    await showPage(page, 'contact');
    await fillContact(page);
    await page.getByRole('button', {name: 'Send Message'}).click();
    await expect(page.locator('#thankYouMessage')).toBeVisible();
    expect(formPosts).toHaveLength(1);
  });
});

test.describe('without web fonts', () => {
  test('text falls back to a system font and stays visible',
      async ({page, blockThirdParty}) => {
        await openSite(page);
        expect(blockThirdParty.some((u) => isHost(u, 'fonts.googleapis.com')))
            .toBe(true);
        const family = await page.evaluate(
            () => getComputedStyle(document.body).fontFamily);
        expect(family).toMatch(/Poppins/);
        expect(family).toMatch(/sans-serif/);
        await expect(page.getByRole('heading', {name: 'About Me'}))
            .toBeVisible();
      });
});

test.describe('reduced motion', () => {
  test.use({reducedMotion: 'reduce'});

  test('navigation still works', async ({page}) => {
    await openSite(page);
    await showPage(page, 'resume');
    await showPage(page, 'about');
  });

  // Regression test for #172.
  test('the page fade and the transitions are switched off', async ({page}) => {
    await openSite(page);
    await showPage(page, 'resume');
    const motion = await page.evaluate(() => {
      const seconds = (value) => Math.max(...value.split(',').map(
          (part) => parseFloat(part) * (part.trim().endsWith('ms') ? 0.001 : 1)));
      const article = getComputedStyle(
          document.querySelector('article.active'));
      const animated = [...document.querySelectorAll('body *')]
          .filter((el) => seconds(getComputedStyle(el).transitionDuration) > 0.01)
          .map((el) => el.className || el.tagName);
      return {
        fade: article.animationName === 'none' ? 0 :
            seconds(article.animationDuration),
        transitions: [...new Set(animated)],
      };
    });
    expect(motion.fade, 'page fade-in duration (s)').toBeLessThanOrEqual(0.01);
    expect(motion.transitions, 'elements with transitions').toEqual([]);
  });
});
