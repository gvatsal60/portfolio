// Helpers shared by the specs.
const {expect} = require('@playwright/test');

const PAGES = ['about', 'resume', 'contact'];
const TAB = {about: 'About', resume: 'Resume', contact: 'Contact'};

/** Open the site and wait until script.js has attached its handlers. */
async function openSite(page) {
  await page.goto('/', {waitUntil: 'load'});
  await expect(page.locator('article[data-page="about"]')).toHaveClass(
      /\bactive\b/);
}

/** The navbar button for a page ("about", "resume" or "contact"). */
function tab(page, name) {
  return page.getByRole('button', {name: TAB[name], exact: true});
}

/** Show a page through the navbar and wait until it is the active one. */
async function showPage(page, name) {
  await tab(page, name).click();
  await expect(page.locator(`article[data-page="${name}"]`)).toHaveClass(
      /\bactive\b/);
}

/** The pages and tabs that currently have the "active" class. */
async function activeState(page) {
  return page.evaluate(() => ({
    pages: [...document.querySelectorAll('[data-page]')]
        .filter((el) => el.classList.contains('active'))
        .map((el) => el.dataset.page),
    tabs: [...document.querySelectorAll('[data-nav-link]')]
        .filter((el) => el.classList.contains('active'))
        .map((el) => el.textContent.trim()),
  }));
}

/** True when the sidebar's "Show Contacts" button is shown (narrow layout). */
async function hasSidebarButton(page) {
  return page.locator('[data-sidebar-btn]').isVisible();
}

/**
 * Make the social links visible. On narrow screens they are collapsed (and so
 * hidden from assistive technology) until "Show Contacts" is pressed.
 */
async function showContacts(page) {
  if (await hasSidebarButton(page)) {
    await page.locator('[data-sidebar-btn]').click();
  }
  await expect(page.locator('#sidebar-contacts')).toBeVisible();
}

const VALID_CONTACT = {
  'Full Name': 'Test User',
  'Email Address': 'test@example.com',
  'Phone Number': '+91 12345 67890',
  'Your Message': 'Hello from the tests',
};

/** Fill the contact form by label. Only the given fields are touched. */
async function fillContact(page, values = VALID_CONTACT) {
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, {exact: true}).fill(value);
  }
}

/** Horizontal overflow of the page in CSS pixels (0 when nothing sticks out). */
async function horizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth -
      document.documentElement.clientWidth);
}

module.exports = {
  PAGES,
  TAB,
  VALID_CONTACT,
  openSite,
  tab,
  showPage,
  activeState,
  hasSidebarButton,
  showContacts,
  fillContact,
  horizontalOverflow,
};
