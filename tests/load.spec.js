// Page load: metadata, rendering mode, assets, favicons and console health.
const {test, expect} = require('./support/fixtures');
const {PAGES, openSite, showPage} = require('./support/helpers');

test.describe('page load', () => {
  test('has the right title, language and meta tags', async ({page}) => {
    await openSite(page);
    await expect(page).toHaveTitle('Portfolio');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('meta[charset]')).toHaveAttribute('charset',
        /utf-8/i);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        'content', /width=device-width/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        'content', /Vatsal Gupta/);
    await expect(page.locator('meta[name="author"]')).toHaveAttribute(
        'content', /Vatsal Gupta/);
  });

  test('renders in standards mode (front matter removed)', async ({page}) => {
    await openSite(page);
    expect(await page.evaluate(() => document.compatMode)).toBe('CSS1Compat');
    const stray = await page.evaluate(() => [...document.body.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
        .map((n) => n.textContent.trim()));
    expect(stray).toEqual([]);
  });

  test('no Liquid tags are left in the page', async ({page}) => {
    await openSite(page);
    const html = await page.content();
    expect(html).not.toContain('{{');
    expect(html).not.toContain('{%');
    // Locally the Liquid defaults apply; CI injects the real URLs.
    await expect(page.locator('#contactForm')).toHaveAttribute('action', '#');
    await expect(page.locator('article[data-page="resume"] a[target]'))
        .toHaveAttribute('href', '#');
  });

  test('every local asset loads without errors', async ({page}) => {
    const failures = [];
    page.on('response', (r) => {
      if (r.url().startsWith('http://127.0.0.1') && r.status() >= 400) {
        failures.push(`${r.status()} ${r.url()}`);
      }
    });
    page.on('requestfailed', (r) => {
      if (r.url().startsWith('http://127.0.0.1')) {
        failures.push(`failed ${r.url()}`);
      }
    });
    await openSite(page);
    for (const name of PAGES) {
      await showPage(page, name);
    }
    expect(failures).toEqual([]);
  });

  test('every image is decoded and has alt text', async ({page}) => {
    await openSite(page);
    const images = page.locator('img');
    await expect(images).toHaveCount(5);
    for (const img of await images.all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((el) => el.complete &&
          el.naturalWidth > 0), await img.getAttribute('src')).toBe(true);
      await expect(img).toHaveAttribute('alt', /\S/);
    }
  });

  test('every favicon link points to a real image', async ({page, request}) => {
    await openSite(page);
    const links = await page.$$eval(
        'link[rel~="icon"], link[rel="apple-touch-icon"]',
        (els) => els.map((l) => ({rel: l.rel, href: l.href})));
    expect(links.map((l) => l.rel)).toEqual(
        ['icon', 'shortcut icon', 'apple-touch-icon']);
    const expectedType = {
      svg: 'image/svg+xml',
      ico: 'image/vnd.microsoft.icon',
      png: 'image/png',
    };
    for (const link of links) {
      const response = await request.get(link.href);
      expect(response.status(), link.href).toBe(200);
      const ext = new URL(link.href).pathname.split('.').pop();
      expect(response.headers()['content-type'], link.href)
          .toContain(expectedType[ext]);
      expect((await response.body()).length, link.href).toBeGreaterThan(100);
    }
  });

  test('the ICO URL is versioned so browsers drop the old cached icon',
      async ({page}) => {
        await openSite(page);
        await expect(page.locator('link[rel="shortcut icon"]'))
            .toHaveAttribute('href', /logo\.ico\?v=\d+$/);
      });

  test('third-party scripts use subresource integrity', async ({page}) => {
    await openSite(page);
    const scripts = await page.$$eval('script[src^="https://"]',
        (els) => els.map((s) => ({
          src: s.src,
          integrity: s.integrity,
          crossOrigin: s.crossOrigin,
        })));
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) {
      expect(s.integrity, s.src).toMatch(/^sha(256|384|512)-/);
      expect(s.crossOrigin, s.src).toBe('anonymous');
    }
  });

  test('has no console errors through a full visit', async ({page}) => {
    await openSite(page);
    for (const name of PAGES) {
      await showPage(page, name);
    }
    // The consoleErrors fixture asserts there were none.
  });
});
