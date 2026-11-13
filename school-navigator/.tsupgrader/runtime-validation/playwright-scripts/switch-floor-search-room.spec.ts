import { test, expect } from '@playwright/test';

test.use({ channel: 'msedge' });

test('switch-floor-search-room', async ({ page }) => {
  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin === "http://127.0.0.1:5173") {
      await route.continue();
    } else {
      await route.abort("blockedbyclient");
    }
  });
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Upper floor' }).click();
  await page.getByRole('searchbox', { name: 'Find a room' }).fill('Student Services');
  await page.getByRole('button', { name: 'Student Services Student support' }).click();
  await expect(page.getByText('SELECTED ROOMStudent ServicesRoom 208 · Upper floor Rooms Stairs Entrance↻Drag')).toHaveText("SELECTED ROOMStudent ServicesRoom 208 · Upper floor Rooms Stairs Entrance↻Drag to rotate · Scroll to zoom · Click a room to select");
});
