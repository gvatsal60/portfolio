// Accessibility: axe-core audits of every page state, plus keyboard access.
const AxeBuilder = require('@axe-core/playwright').default;
const {test, expect} = require('./support/fixtures');
const {PAGES, openSite, showPage, hasSidebarButton, fillContact} =
    require('./support/helpers');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

/** Run axe and return the violations in a readable form. */
async function audit(page) {
  // Wait for the page fade-in so colour contrast is measured at full opacity.
  await page.waitForFunction(() => [...document.querySelectorAll('article')]
      .filter((a) => a.classList.contains('active'))
      .every((a) => getComputedStyle(a).opacity === '1'));
  const {violations} = await new AxeBuilder({page}).withTags(TAGS).analyze();
  return violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.map((n) => n.target.join(' ')),
  }));
}

test.describe('axe-core audit', () => {
  for (const name of PAGES) {
    test(`the ${name} page has no violations`, async ({page}) => {
      await openSite(page);
      await showPage(page, name);
      expect(await audit(page)).toEqual([]);
    });
  }

  test('the open sidebar has no violations', async ({page}) => {
    await openSite(page);
    test.skip(!(await hasSidebarButton(page)), 'no toggle at this width');
    await page.locator('[data-sidebar-btn]').click();
    await expect(page.locator('#sidebar-contacts')).toBeVisible();
    expect(await audit(page)).toEqual([]);
  });

  test('the form with invalid input has no violations', async ({page}) => {
    await openSite(page);
    await showPage(page, 'contact');
    await fillContact(page, {'Email Address': 'not-an-email'});
    expect(await audit(page)).toEqual([]);
  });

  test('the thank-you message has no violations', async ({page}) => {
    await openSite(page);
    await showPage(page, 'contact');
    await fillContact(page);
    await page.getByRole('button', {name: 'Send Message'}).click();
    await expect(page.locator('#thankYouMessage')).toBeVisible();
    expect(await audit(page)).toEqual([]);
  });
});

/** WCAG relative luminance of an [r, g, b] colour (0-255). */
function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two [r, g, b] colours. */
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test.describe('colour contrast axe cannot measure', () => {
  // The service cards draw their background in a ::before pseudo-element,
  // which axe reports as "incomplete". Check those colours directly against
  // every stop of the card's background, composited over its base colour.
  test('service card text has at least 4.5:1 contrast', async ({page}) => {
    await openSite(page);
    const cards = await page.$$eval('.service-item', (items) => items.map(
        (item) => {
          const parse = (s) => [...s.matchAll(/rgba?\(([^)]+)\)/g)].map(
              (m) => m[1].split(',').map(Number));
          const before = getComputedStyle(item, '::before');
          const texts = [...item.querySelectorAll('h4, p')].map((el) => ({
            text: el.textContent.trim().slice(0, 30),
            color: parse(getComputedStyle(el).color)[0],
          }));
          return {
            base: parse(before.backgroundColor)[0],
            stops: parse(before.backgroundImage),
            texts,
          };
        }));
    expect(cards).toHaveLength(4);
    for (const card of cards) {
      // Each gradient stop over the base colour, plus the base on its own.
      const backgrounds = [card.base.slice(0, 3), ...card.stops.map((s) => {
        const alpha = s.length > 3 ? s[3] : 1;
        return [0, 1, 2].map((i) => s[i] * alpha + card.base[i] * (1 - alpha));
      })];
      for (const {text, color} of card.texts) {
        const worst = Math.min(...backgrounds.map((bg) => contrast(color, bg)));
        expect(worst, `"${text}"`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

test.describe('keyboard', () => {
  test('Tab reaches the navbar, every form field and the Send button',
      async ({page}) => {
        await openSite(page);
        await showPage(page, 'contact');
        await page.locator('body').focus();
        const reached = new Set();
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press('Tab');
          reached.add(await page.evaluate(() => {
            const el = document.activeElement;
            return el.id || el.getAttribute('aria-label') ||
                el.textContent.trim().replace(/\s+/g, ' ');
          }));
        }
        for (const expected of ['About', 'Resume', 'Contact',
          'contact-fullname', 'contact-email', 'contact-phone',
          'contact-message']) {
          expect([...reached], expected).toContain(expected);
        }
        expect([...reached].some((r) => r.includes('Send Message'))).toBe(true);
      });

  // Programmatic focus() would also succeed for tabindex="-1" controls, so
  // this walks the page with the Tab key instead.
  for (const name of PAGES) {
    test(`Tab reaches every visible link and button on the ${name} page`,
        async ({page}) => {
          await openSite(page);
          await showPage(page, name);
          // Number the controls a visitor can see and use.
          const expected = await page.evaluate((pageName) => {
            const scope = [
              ...document.querySelectorAll('.navbar, .sidebar'),
              document.querySelector(`article[data-page="${pageName}"]`),
            ];
            const controls = scope.flatMap((el) =>
              [...el.querySelectorAll('a[href], button')])
                .filter((el) => el.checkVisibility({visibilityProperty: true}) &&
                    !el.disabled);
            controls.forEach((el, i) => {
              el.dataset.kb = String(i);
            });
            return controls.map((el) =>
              el.getAttribute('aria-label') ||
                  el.textContent.trim().replace(/\s+/g, ' '));
          }, name);
          expect(expected.length).toBeGreaterThan(3);
          await page.locator('body').focus();
          const reached = new Set();
          for (let i = 0; i < expected.length + 10; i++) {
            await page.keyboard.press('Tab');
            const kb = await page.evaluate(
                () => document.activeElement.dataset.kb);
            if (kb !== undefined) {
              reached.add(Number(kb));
            }
          }
          const missed = expected.filter((_, i) => !reached.has(i));
          expect(missed, 'controls Tab never reaches').toEqual([]);
        });
  }
});
