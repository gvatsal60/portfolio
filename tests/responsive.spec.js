// Layout at common phone, tablet and desktop sizes.
const {test, expect} = require('./support/fixtures');
const {PAGES, openSite, showPage, horizontalOverflow} =
    require('./support/helpers');

const SIZES = [
  [320, 568], [360, 780], [390, 844], [414, 896], [480, 800], [580, 900],
  [768, 1024], [1024, 768], [1250, 800], [1366, 768], [1920, 1080],
  [844, 390], // phone in landscape
];

/** Every element in `selector` fits between 0 and the viewport width. */
async function expectInsideViewport(page, selector) {
  const width = page.viewportSize().width;
  const boxes = await page.$$eval(selector, (els) => els
      .filter((el) => el.getClientRects().length)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {left: r.left, right: r.right, el: el.outerHTML.slice(0, 60)};
      }));
  for (const box of boxes) {
    expect(box.left, box.el).toBeGreaterThanOrEqual(-0.5);
    expect(box.right, box.el).toBeLessThanOrEqual(width + 0.5);
  }
}

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({viewport: {width, height}});

    test('no page overflows sideways', async ({page}) => {
      await openSite(page);
      for (const name of PAGES) {
        await showPage(page, name);
        expect(await horizontalOverflow(page), `${name} overflows`)
            .toBeLessThanOrEqual(0);
      }
    });

    test('cards, buttons and form fields fit on screen', async ({page}) => {
      await openSite(page);
      await expectInsideViewport(page, '.service-item, .navbar-link');
      await showPage(page, 'resume');
      await expectInsideViewport(page, 'article.active button');
      await showPage(page, 'contact');
      await expectInsideViewport(page, '.form-input, [data-form-btn]');
    });

    test('the sidebar contacts fit on screen when shown', async ({page}) => {
      await openSite(page);
      const btn = page.locator('[data-sidebar-btn]');
      if (await btn.isVisible()) {
        await btn.click();
        await expect(page.locator('#sidebar-contacts')).toBeVisible();
      }
      await expectInsideViewport(page, '.social-link');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  });
}
