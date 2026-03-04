import { expect, test } from '@playwright/test';

const routes = [
  { path: '/', expectedImagePath: '/og/home.png' },
  { path: '/hello-world', expectedImagePath: '/og/hello-world.png' },
  { path: '/idempotency', expectedImagePath: '/og/idempotency.png' },
] as const;

test.describe('Social metadata', () => {
  for (const route of routes) {
    test(`${route.path} exposes Open Graph and Twitter image tags`, async ({ page }) => {
      await page.goto(route.path);

      const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
      const ogDescription = await page
        .locator('meta[property="og:description"]')
        .getAttribute('content');
      const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
      const ogImageAlt = await page
        .locator('meta[property="og:image:alt"]')
        .getAttribute('content');
      const twitterCard = await page.locator('meta[name="twitter:card"]').getAttribute('content');
      const twitterImage = await page.locator('meta[name="twitter:image"]').getAttribute('content');
      const twitterImageAlt = await page
        .locator('meta[name="twitter:image:alt"]')
        .getAttribute('content');

      expect(ogTitle).toBeTruthy();
      expect(ogDescription).toBeTruthy();
      expect(ogImage).toBeTruthy();
      expect(ogImageAlt).toBeTruthy();
      expect(ogImage).toContain(route.expectedImagePath);
      expect(twitterCard).toBe('summary_large_image');
      expect(twitterImage).toContain(route.expectedImagePath);
      expect(twitterImageAlt).toBe(ogImageAlt);
    });
  }
});
