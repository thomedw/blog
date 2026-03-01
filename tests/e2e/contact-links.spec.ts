import { expect, test } from '@playwright/test';

test.describe('Contact section and author byline links', () => {
  test('Homepage exposes 3 contact links with safe external attrs', async ({ page }) => {
    await page.goto('/');

    const contactSection = page.locator('#contact');
    await expect(contactSection.getByRole('heading', { name: 'Contact Me' })).toBeVisible();

    const contactLinks = contactSection.locator('a.contact-link');
    await expect(contactLinks).toHaveCount(3);

    const expectedHrefs = [
      'https://t.me/thomaskatalis',
      'https://x.com/thomaskatalis',
      'https://www.linkedin.com/in/thomaskatalis/',
    ];

    for (const [index, expectedHref] of expectedHrefs.entries()) {
      const link = contactLinks.nth(index);
      await expect(link).toHaveAttribute('href', expectedHref);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
      await expect(link).toHaveAttribute('rel', /noreferrer/);
    }
  });

  test('Post byline author links to homepage contact anchor', async ({ page }) => {
    const postPaths = ['/hello-world', '/idempotency'];

    for (const postPath of postPaths) {
      await page.goto(postPath);

      const authorLink = page.locator('.post-meta .author-link');
      await expect(authorLink).toHaveText('Thomas Edwin Santosa');
      await expect(authorLink).toHaveAttribute('href', /#contact$/);
    }
  });
});
