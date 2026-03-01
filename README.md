# Interactive Blog (Astro + TypeScript + MDX)

A starter for an interactive engineering blog with inline demos and GitHub Pages auto-deploy.

## Local development

```bash
npm install
npm run dev
```

Open: `http://localhost:4321`

## Write a new article

1. Create a new `src/pages/<slug>.mdx` file.
2. Import interactive components from `src/components/*.tsx`.
3. Link the page from `src/pages/index.astro`.

Example:

```mdx
import IdempotencyDemo from '../components/IdempotencyDemo';

# My Post

<IdempotencyDemo client:load />
```

## Deploy on merge to main

This repo includes `.github/workflows/deploy.yml`.

1. Push this project to GitHub.
2. In GitHub repo settings, enable Pages source: **GitHub Actions**.
3. Merge a PR to `main`.
4. Workflow builds and deploys automatically.

## Embed X posts

Inside MDX:

```mdx
<blockquote class="twitter-tweet">
  <a href="https://x.com/{user}/status/{id}">X post</a>
</blockquote>
<script async src="https://platform.twitter.com/widgets.js"></script>
```
