// Navbar: switching between the About, Resume and Contact pages.
const {test, expect} = require('./support/fixtures');
const {PAGES, TAB, openSite, tab, showPage, activeState} =
    require('./support/helpers');

test.describe('navigation', () => {
  test('starts on About', async ({page}) => {
    await openSite(page);
    expect(await activeState(page)).toEqual({pages: ['about'], tabs: ['About']});
    await expect(page.locator('article[data-page="about"]')).toBeVisible();
  });

  for (const name of PAGES) {
    test(`the ${TAB[name]} tab shows only that page`, async ({page}) => {
      await openSite(page);
      await showPage(page, name);
      expect(await activeState(page)).toEqual(
          {pages: [name], tabs: [TAB[name]]});
      for (const other of PAGES) {
        const article = page.locator(`article[data-page="${other}"]`);
        if (other === name) {
          await expect(article).toBeVisible();
        } else {
          await expect(article).toBeHidden();
        }
      }
    });
  }

  test('any order of clicks keeps exactly one page and tab active',
      async ({page}) => {
        await openSite(page);
        for (const name of ['resume', 'contact', 'about', 'contact', 'resume',
          'resume', 'about']) {
          await showPage(page, name);
          expect(await activeState(page), `after ${name}`).toEqual(
              {pages: [name], tabs: [TAB[name]]});
        }
      });

  test('switching pages scrolls back to the top', async ({page}) => {
    // A short window, so every page is taller than the screen.
    await page.setViewportSize({width: page.viewportSize().width, height: 400});
    await openSite(page);
    const scrollY = () => page.evaluate(() => window.scrollY);
    // Ending with About -> About checks the script, not the browser: the page
    // does not get shorter, so only scrollTo() can bring it back to the top.
    for (const name of ['resume', 'contact', 'about', 'about']) {
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(scrollY, `scrolled down before ${name}`)
          .toBeGreaterThan(0);
      // Click in the page, so Playwright does not scroll the tab into view.
      await tab(page, name).evaluate((el) => el.click());
      await expect.poll(scrollY, `back at the top after ${name}`).toBe(0);
    }
  });

  test('tabs work from the keyboard', async ({page}) => {
    await openSite(page);
    await tab(page, 'contact').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('article[data-page="contact"]')).toHaveClass(
        /\bactive\b/);
    await tab(page, 'resume').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('article[data-page="resume"]')).toHaveClass(
        /\bactive\b/);
  });

  test('the navbar stays on screen on every page', async ({page}) => {
    await openSite(page);
    const width = page.viewportSize().width;
    for (const name of PAGES) {
      await showPage(page, name);
      for (const t of PAGES) {
        const box = await tab(page, t).boundingBox();
        expect(box, `${t} tab on ${name}`).not.toBeNull();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  });
});
