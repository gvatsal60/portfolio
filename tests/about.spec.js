// About page: the profile, the introduction and the "What I'm Doing" cards.
const {test, expect} = require('./support/fixtures');
const {openSite} = require('./support/helpers');

const SERVICES = [
  ['System Design', 'images/icon-design.svg', 'design icon'],
  ['Software Development', 'images/icon-dev.svg', 'development icon'],
  ['DevOps', 'images/icon-devops.svg', 'devops icon'],
  ['Engineering Excellence', 'images/icon-photo.svg', 'camera icon'],
];

test.describe('about page', () => {
  test('shows the name, title and avatar', async ({page}) => {
    await openSite(page);
    await expect(page.getByRole('heading', {level: 1})).toHaveText(
        'Vatsal Gupta');
    await expect(page.locator('.info-content .title')).toHaveText(
        'Software Engineer');
    await expect(page.getByRole('img', {name: 'Vatsal Gupta'})).toBeVisible();
  });

  test('has the About Me heading and three paragraphs', async ({page}) => {
    await openSite(page);
    await expect(page.getByRole('heading', {name: 'About Me'})).toBeVisible();
    const paragraphs = page.locator('.about-text').first().locator('p');
    await expect(paragraphs).toHaveCount(3);
    for (const p of await paragraphs.all()) {
      expect((await p.innerText()).length).toBeGreaterThan(80);
    }
  });

  test('lists the four services in order with their icons', async ({page}) => {
    await openSite(page);
    const items = page.locator('.service-item');
    await expect(items).toHaveCount(SERVICES.length);
    for (const [i, [title, src, alt]] of SERVICES.entries()) {
      const item = items.nth(i);
      await expect(item.locator('.service-item-title')).toHaveText(title);
      await expect(item.locator('.service-item-text')).not.toBeEmpty();
      const icon = item.locator('img');
      await expect(icon).toHaveAttribute('src', src);
      await expect(icon).toHaveAttribute('alt', alt);
      await expect.poll(() => icon.evaluate((el) => el.naturalWidth), src)
          .toBeGreaterThan(0);
    }
  });

  test('the DevOps card replaced Mobile Experiences', async ({page}) => {
    await openSite(page);
    await expect(page.getByText('Mobile Experiences')).toHaveCount(0);
    await expect(page.locator('img[src*="icon-app"]')).toHaveCount(0);
    await expect(page.locator('.service-item', {hasText: 'DevOps'}))
        .toContainText('CI/CD');
  });

  test('service icons fit inside their 40px frame', async ({page}) => {
    await openSite(page);
    for (const icon of await page.locator('.service-icon-box img').all()) {
      const box = await icon.boundingBox();
      const src = await icon.getAttribute('src');
      expect(box.width, src).toBeLessThanOrEqual(42);
      expect(box.height, src).toBeLessThanOrEqual(42);
    }
  });

  test('the DevOps icon is a valid 40x40 SVG', async ({request}) => {
    const res = await request.get('/images/icon-devops.svg');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/svg+xml');
    const svg = await res.text();
    expect(svg).toMatch(/<svg[^>]*width="40"[^>]*height="40"/);
    expect(svg).toContain('viewBox="0 0 40 40"');
  });
});
