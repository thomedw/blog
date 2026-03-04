import { expect, test } from '@playwright/test';
import {
  joinWithBasePath,
  resolveSocialMeta,
  routePathToImageSlug,
} from '../../src/lib/socialMeta';

test.describe('socialMeta helpers', () => {
  test('routePathToImageSlug maps routes consistently', () => {
    expect(routePathToImageSlug('/')).toBe('home');
    expect(routePathToImageSlug('/hello-world')).toBe('hello-world');
    expect(routePathToImageSlug('/notes/distributed-systems')).toBe('notes-distributed-systems');
  });

  test('joinWithBasePath respects configured base path', () => {
    expect(joinWithBasePath('/og/home.png', '/')).toBe('/og/home.png');
    expect(joinWithBasePath('/og/home.png', '/blog/')).toBe('/blog/og/home.png');
    expect(joinWithBasePath('/blog/og/home.png', '/blog/')).toBe('/blog/og/home.png');
  });

  test('resolveSocialMeta prefers override and computes default alt', () => {
    const resolved = resolveSocialMeta({
      pathname: '/hello-world',
      basePath: '/',
      site: 'https://thomedw.github.io',
      title: 'Hello World',
      socialImage: '/images/custom-card.png',
    });

    expect(resolved.imageUrl).toBe('https://thomedw.github.io/images/custom-card.png');
    expect(resolved.imageAlt).toBe('Hello World social preview');
    expect(resolved.generatedImagePath).toBe('/og/hello-world.png');
  });

  test('resolveSocialMeta keeps absolute URL overrides untouched', () => {
    const resolved = resolveSocialMeta({
      pathname: '/idempotency',
      basePath: '/blog/',
      site: 'https://thomedw.github.io',
      title: 'Idempotency',
      socialImage: 'https://cdn.example.com/cards/idempotency.png',
      socialImageAlt: 'Idempotency diagram card',
    });

    expect(resolved.imageUrl).toBe('https://cdn.example.com/cards/idempotency.png');
    expect(resolved.imageAlt).toBe('Idempotency diagram card');
    expect(resolved.generatedImagePath).toBe('/blog/og/idempotency.png');
  });
});
