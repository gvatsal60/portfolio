// Contact page: labels, validation, the Send button and form submission.
// Submissions are intercepted by the formPosts fixture and never sent.
const {test, expect} = require('./support/fixtures');
const {VALID_CONTACT, openSite, showPage, fillContact} =
    require('./support/helpers');

const FIELDS = [
  // label, id, name, tag/type, autocomplete
  ['Full Name', 'contact-fullname', 'fullname', 'text', 'name'],
  ['Email Address', 'contact-email', 'email', 'email', 'email'],
  ['Phone Number', 'contact-phone', 'phone', 'tel', 'off'],
  ['Your Message', 'contact-message', 'message', 'textarea', 'off'],
];

const sendButton = (page) => page.getByRole('button', {name: 'Send Message'});
const form = (page) => page.locator('#contactForm');
const thanks = (page) => page.locator('#thankYouMessage');

/** Collects alert() messages and dismisses them. */
function recordDialogs(page) {
  const messages = [];
  page.on('dialog', async (d) => {
    messages.push(d.message());
    await d.dismiss();
  });
  return messages;
}

test.beforeEach(async ({page}) => {
  await openSite(page);
  await showPage(page, 'contact');
});

test.describe('contact form fields', () => {
  for (const [label, id, name, type, autocomplete] of FIELDS) {
    test(`"${label}" has a label, id, name and is required`, async ({page}) => {
      const field = page.getByLabel(label, {exact: true});
      await expect(field).toHaveCount(1);
      await expect(field).toHaveId(id);
      await expect(field).toHaveAttribute('name', name);
      await expect(field).toHaveAttribute('placeholder', label);
      await expect(field).toHaveAttribute('autocomplete', autocomplete);
      expect(await field.evaluate((el) => el.required)).toBe(true);
      if (type === 'textarea') {
        expect(await field.evaluate((el) => el.tagName)).toBe('TEXTAREA');
      } else {
        await expect(field).toHaveAttribute('type', type);
      }
    });

    test(`clicking the "${label}" label focuses its field`, async ({page}) => {
      await page.locator(`label[for="${id}"]`).dispatchEvent('click');
      await expect(page.locator(`#${id}`)).toBeFocused();
    });
  }

  test('labels are hidden visually without shifting the layout',
      async ({page}) => {
        for (const label of await page.locator('label.visually-hidden').all()) {
          const box = await label.boundingBox();
          expect(box.width).toBeLessThanOrEqual(1);
          expect(box.height).toBeLessThanOrEqual(1);
          expect(await label.evaluate((el) => getComputedStyle(el).position))
              .toBe('absolute');
        }
      });

  test('ids on the page are unique', async ({page}) => {
    const ids = await page.$$eval('[id]', (els) => els.map((el) => el.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

test.describe('Send Message button', () => {
  test('is the only element marked data-form-btn', async ({page}) => {
    await expect(page.locator('[data-form-btn]')).toHaveCount(1);
    await expect(page.locator('[data-form-btn]')).toHaveText(/Send Message/);
    await expect(sendButton(page)).toHaveAttribute('type', 'submit');
  });

  test('is disabled while the form is incomplete', async ({page}) => {
    await fillContact(page, {'Full Name': 'x'});
    await expect(sendButton(page)).toBeDisabled();
  });

  test('is enabled once every field is valid', async ({page}) => {
    await fillContact(page);
    await expect(sendButton(page)).toBeEnabled();
  });

  for (const [label] of FIELDS) {
    test(`is disabled again when "${label}" is cleared`, async ({page}) => {
      await fillContact(page);
      await fillContact(page, {[label]: ''});
      await expect(sendButton(page)).toBeDisabled();
    });
  }

  for (const bad of ['plainaddress', 'a@', '@example.com', 'a b@c.d']) {
    test(`is disabled for the invalid email "${bad}"`, async ({page}) => {
      await fillContact(page, {...VALID_CONTACT, 'Email Address': bad});
      await expect(sendButton(page)).toBeDisabled();
      expect(await page.getByLabel('Email Address').evaluate(
          (el) => el.validity.typeMismatch)).toBe(true);
    });
  }
});

test.describe('submitting', () => {
  test('posts every field as multipart form data and asks for JSON',
      async ({page, formPosts}) => {
        await fillContact(page);
        await sendButton(page).click();
        await expect.poll(() => formPosts.length).toBe(1);
        const [post] = formPosts;
        expect(new URL(post.url).origin).toBe(new URL(page.url()).origin);
        expect(post.headers['content-type']).toMatch(/^multipart\/form-data/);
        expect(post.headers.accept).toBe('application/json');
        for (const [label, , name] of FIELDS) {
          expect(post.body).toContain(`name="${name}"`);
          expect(post.body).toContain(VALID_CONTACT[label]);
        }
      });

  test('shows the thank-you message and hides the form on success',
      async ({page}) => {
        await expect(thanks(page)).toBeHidden();
        await fillContact(page);
        await sendButton(page).click();
        await expect(thanks(page)).toBeVisible();
        await expect(thanks(page)).toContainText('Thank You!');
        await expect(form(page)).toBeHidden();
      });

  test('pressing Enter in a field submits a valid form',
      async ({page, formPosts}) => {
        await fillContact(page);
        await page.getByLabel('Full Name').press('Enter');
        await expect.poll(() => formPosts.length).toBe(1);
        await expect(thanks(page)).toBeVisible();
      });

  test('one click sends exactly one request', async ({page, formPosts}) => {
    await fillContact(page);
    await sendButton(page).click();
    await expect(thanks(page)).toBeVisible();
    // Give any duplicate request time to show up.
    await page.waitForTimeout(300);
    expect(formPosts).toHaveLength(1);
  });

  test('non-ASCII text is sent unchanged', async ({page, formPosts}) => {
    const message = 'नमस्ते 👋 — "quotes" & <tags>';
    await fillContact(page, {...VALID_CONTACT, 'Your Message': message});
    await sendButton(page).click();
    await expect.poll(() => formPosts.length).toBe(1);
    expect(formPosts[0].body).toContain(message);
  });

  test('an incomplete form is never sent, even when forced',
      async ({page, formPosts}) => {
        await fillContact(page, {'Full Name': 'x'});
        await form(page).evaluate((f) => f.requestSubmit());
        await page.waitForTimeout(300);
        expect(formPosts).toHaveLength(0);
        await expect(thanks(page)).toBeHidden();
      });
});

test.describe('submitting when sending fails', () => {
  // The browser logs failed requests, and script.js logs network errors.
  test.use({allowConsoleErrors: true});

  for (const status of [400, 404, 422, 500, 503]) {
    test(`HTTP ${status} shows an alert and keeps the form`,
        async ({page, formPosts}) => {
          const dialogs = recordDialogs(page);
          formPosts.respond((route) => route.fulfill({status, body: 'no'}));
          await fillContact(page);
          await sendButton(page).click();
          await expect.poll(() => dialogs).toEqual(
              ['There was an issue sending your message. Please try again.']);
          await expect(form(page)).toBeVisible();
          await expect(thanks(page)).toBeHidden();
          // The values are kept, so the visitor can try again.
          await expect(page.getByLabel('Your Message')).toHaveValue(
              VALID_CONTACT['Your Message']);
        });
  }

  test('a network failure shows an alert and logs the error',
      async ({page, formPosts, consoleErrors}) => {
        const dialogs = recordDialogs(page);
        formPosts.respond((route) => route.abort());
        await fillContact(page);
        await sendButton(page).click();
        await expect.poll(() => dialogs).toEqual(
            ['There was an error. Please try again later.']);
        await expect(form(page)).toBeVisible();
        expect(consoleErrors.some((e) => e.includes(
            'Error submitting the form'))).toBe(true);
      });

  test('the form can be sent again after a failure',
      async ({page, formPosts}) => {
        recordDialogs(page);
        formPosts.respond((route) => route.fulfill({status: 500, body: 'no'}));
        await fillContact(page);
        await sendButton(page).click();
        await expect.poll(() => formPosts.length).toBe(1);
        formPosts.respond((route) => route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"ok":true}',
        }));
        await sendButton(page).click();
        await expect(thanks(page)).toBeVisible();
        expect(formPosts).toHaveLength(2);
      });
});
