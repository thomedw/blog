import { expect, test } from '@playwright/test';

test.describe('Theme background rendering', () => {
  test('mobile routes keep themed backgrounds without page-level overflow', async ({ browser }) => {
    const routes = ['/', '/hello-world', '/idempotency'] as const;
    const readStyles = async (route: (typeof routes)[number], colorScheme: 'light' | 'dark') => {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        colorScheme,
      });
      const page = await context.newPage();
      await page.goto(route);
      const styles = await page.evaluate(() => {
        const rootStyles = getComputedStyle(document.documentElement);
        const bodyStyles = getComputedStyle(document.body);
        const postTable = document.querySelector('article > table') as HTMLTableElement | null;
        const postTableStyles = postTable ? getComputedStyle(postTable) : null;

        return {
          themeBgToken: rootStyles.getPropertyValue('--bg').trim(),
          bodyBackgroundImage: bodyStyles.backgroundImage,
          innerWidth: window.innerWidth,
          rootScrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          postTable:
            postTable && postTableStyles
              ? {
                  overflowX: postTableStyles.overflowX,
                  clientWidth: postTable.clientWidth,
                  scrollWidth: postTable.scrollWidth,
                }
              : null,
        };
      });
      await context.close();
      return styles;
    };

    for (const route of routes) {
      const lightStyles = await readStyles(route, 'light');
      const darkStyles = await readStyles(route, 'dark');

      expect(lightStyles.themeBgToken).toBe('#f8f5ef');
      expect(darkStyles.themeBgToken).toBe('#16181c');
      expect(lightStyles.bodyBackgroundImage).not.toBe('none');
      expect(darkStyles.bodyBackgroundImage).not.toBe('none');
      expect(lightStyles.bodyBackgroundImage).toContain('radial-gradient');
      expect(darkStyles.bodyBackgroundImage).toContain('radial-gradient');
      expect(lightStyles.bodyBackgroundImage).not.toBe(darkStyles.bodyBackgroundImage);
      expect(lightStyles.rootScrollWidth).toBeLessThanOrEqual(lightStyles.innerWidth + 1);
      expect(lightStyles.bodyScrollWidth).toBeLessThanOrEqual(lightStyles.innerWidth + 1);
      expect(darkStyles.rootScrollWidth).toBeLessThanOrEqual(darkStyles.innerWidth + 1);
      expect(darkStyles.bodyScrollWidth).toBeLessThanOrEqual(darkStyles.innerWidth + 1);

      if (route === '/idempotency') {
        expect(lightStyles.postTable).not.toBeNull();
        expect(darkStyles.postTable).not.toBeNull();
        expect(lightStyles.postTable?.overflowX).toBe('auto');
        expect(darkStyles.postTable?.overflowX).toBe('auto');
        expect(lightStyles.postTable?.scrollWidth ?? 0).toBeGreaterThan(
          lightStyles.postTable?.clientWidth ?? 0,
        );
        expect(darkStyles.postTable?.scrollWidth ?? 0).toBeGreaterThan(
          darkStyles.postTable?.clientWidth ?? 0,
        );
      }
    }
  });
});
