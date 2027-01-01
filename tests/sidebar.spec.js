// Sidebar: the "Show Contacts" toggle below 1250px and the social links.
const {test, expect} = require('./support/fixtures');
const {openSite, showContacts} = require('./support/helpers');

const SOCIAL = [
  ['LinkedIn', 'https://linkedin.com/in/gvatsal60'],
  ['GitHub', 'https://github.com/gvatsal60'],
  ['Stack Overflow', 'https://stackoverflow.com/users/25239141/vatsal-gupta'],
];

const button = (page) => page.locator('[data-sidebar-btn]');
const contacts = (page) => page.locator('#sidebar-contacts');

test.describe('sidebar on narrow screens', () => {
  // Below 1250px the contacts are collapsed behind a button.
  for (const width of [320, 390, 579, 580, 768, 1024, 1249]) {
    test.describe(`${width}px wide`, () => {
      test.use({viewport: {width, height: 900}});

      test('starts collapsed with aria-expanded="false"', async ({page}) => {
        await openSite(page);
        await expect(button(page)).toBeVisible();
        await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
        await expect(contacts(page)).toBeHidden();
      });

      // Regression test for #168: the name must survive the hidden text.
      test('the button is named "Show Contacts"', async ({page}) => {
        await openSite(page);
        await expect(page.getByRole('button', {name: 'Show Contacts'}))
            .toBeVisible();
      });

      test('aria-controls points at the contacts', async ({page}) => {
        await openSite(page);
        await expect(button(page)).toHaveAttribute('aria-controls',
            'sidebar-contacts');
        await expect(contacts(page)).toHaveCount(1);
      });

      // Regression test for #168: aria-expanded must follow the state.
      test('opens and closes, keeping aria-expanded in sync', async ({page}) => {
        await openSite(page);
        await button(page).click();
        await expect(page.locator('[data-sidebar]')).toHaveClass(/\bactive\b/);
        await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
        await expect(contacts(page)).toBeVisible();
        await button(page).click();
        await expect(page.locator('[data-sidebar]')).not.toHaveClass(
            /\bactive\b/);
        await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
        await expect(contacts(page)).toBeHidden();
      });

      test('can be toggled from the keyboard', async ({page}) => {
        await openSite(page);
        await button(page).focus();
        await page.keyboard.press('Enter');
        await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Space');
        await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
      });
    });
  }

  test.describe('text visibility', () => {
    for (const [width, shown] of [[390, false], [579, false], [580, true],
      [1024, true]]) {
      test(`"Show Contacts" text is ${shown ? 'visible' : 'visually hidden'} ` +
          `at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        await openSite(page);
        const box = await button(page).locator('span').boundingBox();
        if (shown) {
          expect(box.width).toBeGreaterThan(40);
        } else {
          expect(box.width).toBeLessThanOrEqual(1);
          expect(box.height).toBeLessThanOrEqual(1);
        }
      });
    }
  });
});

test.describe('sidebar on wide screens', () => {
  test.use({viewport: {width: 1300, height: 900}});

  test('shows the contacts without a toggle', async ({page}) => {
    await openSite(page);
    await expect(button(page)).toBeHidden();
    await expect(contacts(page)).toBeVisible();
  });
});

test.describe('social links', () => {
  test('there are three, in order, each named after its site',
      async ({page}) => {
        await openSite(page);
        const links = page.locator('.social-link');
        await expect(links).toHaveCount(SOCIAL.length);
        for (const [i, [name, href]] of SOCIAL.entries()) {
          await expect(links.nth(i)).toHaveAttribute('aria-label', name);
          await expect(links.nth(i)).toHaveAttribute('href', href);
        }
      });

  // Regression test for #167.
  test('each link has an accessible name and a decorative icon',
      async ({page}) => {
        await openSite(page);
        await showContacts(page);
        for (const [name] of SOCIAL) {
          const link = page.getByRole('link', {name, exact: true});
          await expect(link).toHaveCount(1);
          await expect(link.locator('ion-icon')).toHaveAttribute('aria-hidden',
              'true');
        }
      });

  test('collapsed links are hidden from assistive technology',
      async ({page}) => {
        await page.setViewportSize({width: 390, height: 844});
        await openSite(page);
        await expect(page.getByRole('link', {name: 'GitHub'})).toHaveCount(0);
        await showContacts(page);
        await expect(page.getByRole('link', {name: 'GitHub'})).toHaveCount(1);
      });

  test('every external link uses https', async ({page}) => {
    await openSite(page);
    const hrefs = await page.$$eval('a[href^="http"]',
        (els) => els.map((a) => a.href));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(href).toMatch(/^https:\/\//);
    }
  });
});
