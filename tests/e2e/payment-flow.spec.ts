import { expect, test } from '@playwright/test';

test.describe('Payment flow simulator E2E', () => {
  const simulatorSection = (page: import('@playwright/test').Page) =>
    page.locator('section', {
      has: page.getByRole('heading', { name: 'Payment Flow Idempotency Simulator' }),
    });

  const graph = (simulator: import('@playwright/test').Locator) =>
    simulator.getByTestId('payment-flow-metric-graph');

  test('manual composition + manual retry handles fail-once gateway', async ({ page }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Flow key').fill('pf-manual-gateway-fail');
    await simulator.getByLabel('Payment amount').fill('99');
    await simulator.getByRole('checkbox', { name: 'Gateway' }).check();

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('failed');

    await simulator.getByRole('button', { name: 'Retry attempt' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('processed');

    await expect(graph(simulator)).toBeVisible();
    await expect(simulator.getByText('Processed Amount')).toBeVisible();
    await expect(simulator.getByText('Gateway Charges')).toBeVisible();
    await expect(simulator.getByText('Emails Sent')).toBeVisible();
    await expect(simulator.getByTestId('graph-value-processedAmount')).toHaveText('$99');
    await expect(simulator.getByTestId('graph-value-gatewayCharges')).toHaveText('1');
    await expect(simulator.getByTestId('graph-value-emailsSent')).toHaveText('1');
  });

  test('manual composition + auto retry succeeds with exponential retry schedule', async ({
    page,
  }) => {
    await page.goto('/idempotency');
    const simulator = simulatorSection(page);

    await simulator.getByLabel('Flow key').fill('pf-auto-gateway-fail');
    await simulator.getByLabel('Payment amount').fill('42');
    await simulator.getByLabel('Auto (max 5, exponential backoff)').check();
    await simulator.getByRole('checkbox', { name: 'Gateway' }).check();

    await simulator.getByRole('button', { name: 'Start flow' }).click();

    await expect(simulator.locator('tbody tr').first()).toContainText('processed', {
      timeout: 6000,
    });
    await expect(simulator.locator('tbody tr').first()).toContainText('auto-retry');
    await expect(simulator.getByTestId('graph-value-processedAmount')).toHaveText('$42');
    await expect(simulator.getByTestId('graph-value-gatewayCharges')).toHaveText('1');
    await expect(simulator.getByTestId('graph-status-label')).toContainText('Attempts: 2');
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
    await expect(simulator.getByTestId('graph-value-emailsSent')).toHaveText('1');

    await page.waitForTimeout(8300);

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.getByTestId('graph-value-emailsSent')).toHaveText('2', {
      timeout: 4000,
    });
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
    await expect(simulator.getByTestId('graph-value-emailsSent')).toHaveText('1');
    await expect(simulator.getByTestId('graph-status-label')).toContainText(
      'Email dedup: permanent',
    );

    await page.waitForTimeout(8300);

    await simulator.getByRole('button', { name: 'Start flow' }).click();
    await expect(simulator.locator('tbody tr').first()).toContainText('duplicate');
    await expect(simulator.getByTestId('graph-value-emailsSent')).toHaveText('1');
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

    await expect(simulator.getByTestId('graph-value-processedAmount')).toHaveText('$70');
    await expect(simulator.getByTestId('graph-value-gatewayCharges')).toHaveText('1');
    await expect(simulator.getByTestId('graph-value-emailsSent')).toHaveText('1');
    await expect(simulator.getByTestId('graph-status-label')).toContainText('Attempts: 2');
  });
});
