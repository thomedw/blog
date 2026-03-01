import { expect, test } from '@playwright/test';

test.describe('Theme background rendering', () => {
  test('dark mode on mobile keeps html and body on dark background layers', async ({ browser }) => {
    const readStyles = async (colorScheme: 'light' | 'dark') => {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        colorScheme,
      });
      const page = await context.newPage();
      await page.goto('/');
      const styles = await page.evaluate(() => {
        const rootStyles = getComputedStyle(document.documentElement);
        const bodyStyles = getComputedStyle(document.body);

        return {
          themeBgToken: rootStyles.getPropertyValue('--bg').trim(),
          bodyBackgroundImage: bodyStyles.backgroundImage,
        };
      });
      await context.close();
      return styles;
    };

    const lightStyles = await readStyles('light');
    const darkStyles = await readStyles('dark');
    expect(lightStyles.themeBgToken).toBe('#f8f5ef');
    expect(darkStyles.themeBgToken).toBe('#16181c');
    expect(lightStyles.bodyBackgroundImage).not.toBe('none');
    expect(darkStyles.bodyBackgroundImage).not.toBe('none');
    expect(lightStyles.bodyBackgroundImage).toContain('radial-gradient');
    expect(darkStyles.bodyBackgroundImage).toContain('radial-gradient');
    expect(lightStyles.bodyBackgroundImage).not.toBe(darkStyles.bodyBackgroundImage);
  });
});
