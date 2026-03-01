import { expect, test } from '@playwright/test';

test.describe('Payment flow simulator E2E', () => {
  const simulatorSection = (page: import('@playwright/test').Page) =>
    page.locator('section', {
      has: page.getByRole('heading', { name: 'Payment Flow Idempotency Simulator' }),
    });

  test('manual composition + manual retry handles fail-once gateway', async ({ page }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Flow key').fill('pf-manual-gateway-fail');
    await simulator.getByLabel('Payment amount').fill('99');
    await simulator.getByLabel('Gateway').check();

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('failed');

    await simulator.getByRole('button', { name: 'Retry attempt' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processed');
    await expect(simulator.getByText('Total processed amount: $99')).toBeVisible();
    await expect(simulator.getByText('Gateway charges: 1')).toBeVisible();
    await expect(simulator.getByText('Emails sent: 1')).toBeVisible();
  });

  test('manual composition + auto retry succeeds with exponential retry schedule', async ({
    page,
  }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Flow key').fill('pf-auto-gateway-fail');
    await simulator.getByLabel('Payment amount').fill('42');
    await simulator.getByLabel('Auto (max 5, exponential backoff)').check();
    await simulator.getByLabel('Gateway').check();

    await simulator.getByRole('button', { name: 'Start flow' }).click();

    await expect(simulator.locator('tbody tr').first()).toContainText('processed', {
      timeout: 6000,
    });
    await expect(simulator.locator('tbody tr').first()).toContainText('auto-retry');
    await expect(simulator.getByText('Total processed amount: $42')).toBeVisible();
    await expect(simulator.getByText('Attempts: 2')).toBeVisible();
  });

  test('manual composition allows email resend after TTL expiry', async ({ page }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Flow key').fill('pf-ttl-expiry');
    await simulator.getByLabel('Payment amount').fill('55');

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processed');

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('duplicate');
    await expect(simulator.getByText('Emails sent: 1')).toBeVisible();

    await page.waitForTimeout(8300);

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.getByText('Emails sent: 2')).toBeVisible({ timeout: 4000 });
  });

  test('manual composition permanent email dedup does not resend after long delay', async ({
    page,
  }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Flow key').fill('pf-email-permanent');
    await simulator.getByLabel('Payment amount').fill('55');
    await simulator.getByLabel('Permanent').check();

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processed');

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('duplicate');
    await expect(simulator.getByText('Emails sent: 1')).toBeVisible();
    await expect(simulator.getByText('Email dedup: permanent')).toBeVisible();

    await page.waitForTimeout(8300);

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('duplicate');
    await expect(simulator.getByText('Emails sent: 1')).toBeVisible();
  });

  test('temporal mode joins duplicate workflow start and preserves single side effects', async ({
    page,
  }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Temporal').check();
    await simulator.getByLabel('Flow key').fill('pf-temporal-join');
    await simulator.getByLabel('Payment amount').fill('70');

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await simulator.getByRole('button', { name: 'Start flow' }).click();

    await expect(simulator.locator('tbody')).toContainText('joined');
    await expect(simulator.locator('tbody')).toContainText('processed', { timeout: 4000 });

    await expect(simulator.getByText('Total processed amount: $70')).toBeVisible();
    await expect(simulator.getByText('Gateway charges: 1')).toBeVisible();
    await expect(simulator.getByText('Emails sent: 1')).toBeVisible();
    await expect(simulator.getByText('Duplicate/no-op count: 1')).toBeVisible();
  });
});
