import { expect, test } from '@playwright/test';

test.describe('Idempotency page E2E', () => {
  const simulatorSection = (page: import('@playwright/test').Page) =>
    page.locator('section', {
      has: page.getByRole('heading', { name: 'Interactive Idempotency Simulator' }),
    });

  test('Database PK mode deduplicates repeated requests', async ({ page }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Idempotency key').fill('db-key-e2e');
    await simulator.getByLabel('Payment amount').fill('120');

    await simulator.getByRole('button', { name: 'Send request' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processed');
    await expect(simulator.getByText('Total processed: $120')).toBeVisible();

    await simulator.getByRole('button', { name: 'Send request' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('duplicate');
    await expect(simulator.getByText('Total processed: $120')).toBeVisible();
  });

  test('Redis mode locks in-flight request and reprocesses after TTL expiry', async ({
    page,
  }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Redis lock + key (5s TTL)').check();
    await simulator.getByLabel('Idempotency key').fill('redis-key-e2e');
    await simulator.getByLabel('Payment amount').fill('55');

    await simulator.getByRole('button', { name: 'Send request' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processing...');

    await simulator.getByRole('button', { name: 'Send request' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('locked');

    await expect(simulator.locator('tbody tr').nth(1)).toContainText(/processed \(\d+s\)/);
    await expect(simulator.getByText('Total processed: $55')).toBeVisible();

    await page.waitForTimeout(5600);
    await expect(simulator.locator('tbody tr').nth(1)).toContainText('processed (expired)');

    await simulator.getByRole('button', { name: 'Send request' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processing...');
    await expect(simulator.getByText('Total processed: $110')).toBeVisible();
  });
});
