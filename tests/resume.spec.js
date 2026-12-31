// Resume page: the download link, and that the contact form cannot disable it.
const {test, expect} = require('./support/fixtures');
const {openSite, showPage, fillContact} = require('./support/helpers');

test.describe('resume page', () => {
  test('has a Download Resume link that opens in a new tab safely',
      async ({page}) => {
        await openSite(page);
        await showPage(page, 'resume');
        const link = page.locator('article[data-page="resume"] a[target]');
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener/);
        await expect(link).toHaveAttribute('rel', /noreferrer/);
        await expect(page.getByRole('button', {name: 'Download Resume'}))
            .toBeVisible();
      });

  test('the Download Resume button is not a form submit button',
      async ({page}) => {
        await openSite(page);
        const btn = page.locator('article[data-page="resume"] button');
        await expect(btn).toHaveText(/Download Resume/);
        await expect(btn).toHaveAttribute('type', 'button');
        await expect(btn).not.toHaveAttribute('data-form-btn');
      });

  // Regression test for #166.
  test('stays enabled while the contact form is incomplete', async ({page}) => {
    await openSite(page);
    await showPage(page, 'contact');
    await fillContact(page, {'Full Name': 'x'});
    await showPage(page, 'resume');
    await expect(page.getByRole('button', {name: 'Download Resume'}))
        .toBeEnabled();
  });

  test('stays enabled after the form is filled and cleared', async ({page}) => {
    await openSite(page);
    await showPage(page, 'contact');
    await fillContact(page);
    await fillContact(page, {'Full Name': ''});
    await showPage(page, 'resume');
    await expect(page.getByRole('button', {name: 'Download Resume'}))
        .toBeEnabled();
  });
});
