import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import remarkMermaid from 'remark-mermaidjs';

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://example.github.io',
  base: process.env.BASE_PATH ?? '/',
  integrations: [
    mdx({
      remarkPlugins: [remarkMath, [remarkMermaid, { launchOptions: { headless: true } }]],
      rehypePlugins: [rehypeKatex],
    }),
    react(),
    sitemap(),
  ],
});
