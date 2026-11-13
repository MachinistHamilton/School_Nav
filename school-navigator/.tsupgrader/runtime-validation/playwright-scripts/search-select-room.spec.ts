import { test, expect } from '@playwright/test';

test.use({ channel: 'msedge' });

test('search-select-room', async ({ page }) => {
  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin === "http://127.0.0.1:5173") {
      await route.continue();
    } else {
      await route.abort("blockedbyclient");
    }
  });
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('searchbox', { name: 'Find a room' }).fill('Library');
  await page.getByRole('button', { name: 'Library Learning' }).click();
  await expect(page.getByRole('button', { name: 'Library Learning ↗' })).toHaveText("105LibraryLearning↗");
});
