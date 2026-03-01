import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? '';
const onGitHubActions = process.env.GITHUB_ACTIONS === 'true';

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://example.github.io',
  base: process.env.BASE_PATH ?? (onGitHubActions && repoName ? `/${repoName}` : '/'),
  integrations: [mdx(), react(), sitemap()]
});
