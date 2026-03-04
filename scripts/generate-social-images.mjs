import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const IMAGE_WIDTH = 1200;
const IMAGE_HEIGHT = 630;
const SUPPORTED_PAGE_EXTENSIONS = new Set(['.astro', '.md', '.mdx']);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PAGES_DIR = path.join(ROOT_DIR, 'src', 'pages');
const SOCIAL_PAGES_CONFIG_PATH = path.join(ROOT_DIR, 'src', 'config', 'socialPages.ts');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'og');

const ensureLeadingSlash = (value) => (value.startsWith('/') ? value : `/${value}`);
const removeTrailingSlashes = (value) => value.replace(/\/+$/, '');
const normalizePath = (value) => {
  const withLeadingSlash = ensureLeadingSlash(value || '/');
  const withoutTrailingSlash = removeTrailingSlashes(withLeadingSlash);
  return withoutTrailingSlash === '' ? '/' : withoutTrailingSlash;
};

const routePathToImageSlug = (routePath) => {
  const normalizedRoute = normalizePath(routePath);
  if (normalizedRoute === '/') {
    return 'home';
  }

  const slug = normalizedRoute
    .slice(1)
    .replace(/\//g, '-')
    .replace(/[^a-zA-Z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  return slug || 'page';
};

const escapeXml = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const stripOuterQuotes = (value) => {
  if (!value) {
    return value;
  }

  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return value.slice(1, -1);
  }
  return value;
};

const parseFrontmatter = (fileContents, filePath) => {
  const match = fileContents.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    throw new Error(`Missing frontmatter in ${path.relative(ROOT_DIR, filePath)}.`);
  }

  const frontmatter = {};
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const delimiterIndex = trimmed.indexOf(':');
    if (delimiterIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, delimiterIndex).trim();
    const rawValue = trimmed.slice(delimiterIndex + 1).trim();
    if (!key) {
      continue;
    }

    frontmatter[key] = stripOuterQuotes(rawValue);
  }

  return frontmatter;
};

const routeFromPageFile = (filePath) => {
  const relativePath = path.relative(PAGES_DIR, filePath);
  const extension = path.extname(relativePath);
  const withoutExtension = relativePath.slice(0, -extension.length);
  const segments = withoutExtension.split(path.sep).filter(Boolean);

  if (segments.at(-1) === 'index') {
    segments.pop();
  }

  if (segments.some((segment) => segment.includes('[') || segment.includes(']'))) {
    throw new Error(
      `Dynamic route "${relativePath}" is not supported for automatic OG generation. Add a static route or explicit custom image.`,
    );
  }

  return segments.length === 0 ? '/' : `/${segments.join('/')}`;
};

const discoverPageFiles = async (dirPath) => {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith('_') || entry.name.startsWith('.')) {
      continue;
    }

    const absolutePath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await discoverPageFiles(absolutePath)));
      continue;
    }

    const extension = path.extname(entry.name);
    if (!SUPPORTED_PAGE_EXTENSIONS.has(extension)) {
      continue;
    }

    files.push(absolutePath);
  }

  return files;
};

const loadSocialPagesConfig = async () => {
  const source = await fs.readFile(SOCIAL_PAGES_CONFIG_PATH, 'utf8');
  const executableSource = source.replace(
    /export\s+const\s+socialPages\s*=/,
    'const socialPages =',
  );
  if (!executableSource.includes('const socialPages =')) {
    throw new Error(
      `Could not find "export const socialPages =" in ${path.relative(ROOT_DIR, SOCIAL_PAGES_CONFIG_PATH)}.`,
    );
  }

  let socialPages;
  try {
    socialPages = new Function(`${executableSource}\nreturn socialPages;`)();
  } catch (error) {
    throw new Error(
      `Failed to parse ${path.relative(ROOT_DIR, SOCIAL_PAGES_CONFIG_PATH)}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!socialPages || typeof socialPages !== 'object' || Array.isArray(socialPages)) {
    throw new Error(
      `socialPages must be an object in ${path.relative(ROOT_DIR, SOCIAL_PAGES_CONFIG_PATH)}.`,
    );
  }

  return socialPages;
};

const normalizeMetadataString = (value) => (typeof value === 'string' ? value.trim() : '');

const wrapText = (text, maxCharsPerLine, maxLines) => {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [''];
  }

  const lines = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
    }

    currentLine = word;
    if (lines.length === maxLines) {
      break;
    }
  }

  if (lines.length < maxLines && currentLine) {
    lines.push(currentLine);
  }

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }

  const wasTruncated = lines.join(' ').length < text.trim().length;
  if (wasTruncated && lines.length > 0) {
    const lastIndex = lines.length - 1;
    lines[lastIndex] = `${lines[lastIndex].replace(/\.*$/, '')}...`;
  }

  return lines;
};

const createSocialSvg = ({ title, description, routePath }) => {
  const safeTitle = normalizeMetadataString(title);
  const safeDescription = normalizeMetadataString(description);
  const titleLines = wrapText(safeTitle, 28, 2);
  const descriptionLines = wrapText(safeDescription, 56, 3);
  const footerText =
    routePath === '/' ? 'thomedw.github.io/blog' : `thomedw.github.io/blog${routePath}`;

  const titleNodes = titleLines
    .map(
      (line, index) =>
        `<text x="72" y="${180 + index * 70}" font-size="58" font-family="Georgia, 'Times New Roman', serif" font-weight="700" fill="#f7f7f7">${escapeXml(line)}</text>`,
    )
    .join('');

  const descriptionNodes = descriptionLines
    .map(
      (line, index) =>
        `<text x="72" y="${350 + index * 42}" font-size="32" font-family="'Trebuchet MS', Tahoma, sans-serif" fill="#e7eef7">${escapeXml(line)}</text>`,
    )
    .join('');

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${IMAGE_WIDTH}" height="${IMAGE_HEIGHT}" viewBox="0 0 ${IMAGE_WIDTH} ${IMAGE_HEIGHT}">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#0f172a" />
          <stop offset="55%" stop-color="#1f3b60" />
          <stop offset="100%" stop-color="#2d6a8d" />
        </linearGradient>
      </defs>
      <rect width="${IMAGE_WIDTH}" height="${IMAGE_HEIGHT}" fill="url(#bg)" />
      <circle cx="1020" cy="120" r="220" fill="#7dd3fc" fill-opacity="0.12" />
      <circle cx="160" cy="560" r="240" fill="#f59e0b" fill-opacity="0.09" />
      <rect x="0" y="0" width="${IMAGE_WIDTH}" height="10" fill="#f59e0b" />
      <text x="72" y="88" font-size="30" font-family="'Trebuchet MS', Tahoma, sans-serif" fill="#ffd9a6">Thomas Edwin Santosa</text>
      ${titleNodes}
      ${descriptionNodes}
      <line x1="72" y1="520" x2="1128" y2="520" stroke="#ffffff" stroke-opacity="0.2" stroke-width="2" />
      <text x="72" y="574" font-size="27" font-family="'Trebuchet MS', Tahoma, sans-serif" fill="#d6e4f3">${escapeXml(footerText)}</text>
    </svg>
  `;
};

const validateAstroRoutes = (astroRouteEntries, socialPagesConfig) => {
  const astroRoutes = new Set(astroRouteEntries.map((entry) => entry.routePath));
  const configuredRoutes = Object.keys(socialPagesConfig);

  const missingRoutes = [...astroRoutes].filter(
    (routePath) => !Object.prototype.hasOwnProperty.call(socialPagesConfig, routePath),
  );
  if (missingRoutes.length > 0) {
    throw new Error(
      `Missing socialPages metadata for Astro routes: ${missingRoutes.sort().join(', ')}. Update src/config/socialPages.ts.`,
    );
  }

  const extraRoutes = configuredRoutes.filter((routePath) => !astroRoutes.has(routePath));
  if (extraRoutes.length > 0) {
    throw new Error(
      `socialPages contains routes not found in src/pages: ${extraRoutes.sort().join(', ')}. Remove or add matching pages.`,
    );
  }
};

const toSocialEntry = ({
  routePath,
  sourcePath,
  title,
  description,
  socialImage,
  socialImageAlt,
}) => {
  const normalizedTitle = normalizeMetadataString(title);
  const normalizedDescription = normalizeMetadataString(description);
  const normalizedSocialImage = normalizeMetadataString(socialImage);
  const normalizedSocialImageAlt = normalizeMetadataString(socialImageAlt);

  if (!normalizedTitle) {
    throw new Error(
      `Missing title for route ${routePath} (${path.relative(ROOT_DIR, sourcePath)}).`,
    );
  }

  if (!normalizedDescription) {
    throw new Error(
      `Missing description for route ${routePath} (${path.relative(ROOT_DIR, sourcePath)}).`,
    );
  }

  return {
    routePath,
    sourcePath,
    title: normalizedTitle,
    description: normalizedDescription,
    socialImage: normalizedSocialImage || undefined,
    socialImageAlt: normalizedSocialImageAlt || undefined,
  };
};

const cleanupStaleImages = async (expectedSlugs) => {
  try {
    const existingFiles = await fs.readdir(OUTPUT_DIR, { withFileTypes: true });
    await Promise.all(
      existingFiles
        .filter((entry) => entry.isFile() && entry.name.endsWith('.png'))
        .map(async (entry) => {
          const slug = entry.name.slice(0, -4);
          if (!expectedSlugs.has(slug)) {
            await fs.unlink(path.join(OUTPUT_DIR, entry.name));
          }
        }),
    );
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
};

const main = async () => {
  const pageFiles = await discoverPageFiles(PAGES_DIR);
  const uniqueRouteMap = new Map();
  const pageEntries = pageFiles.map((filePath) => {
    const routePath = routeFromPageFile(filePath);
    const extension = path.extname(filePath);

    if (uniqueRouteMap.has(routePath)) {
      const firstPath = uniqueRouteMap.get(routePath);
      throw new Error(
        `Duplicate route "${routePath}" found in ${path.relative(ROOT_DIR, firstPath)} and ${path.relative(ROOT_DIR, filePath)}.`,
      );
    }

    uniqueRouteMap.set(routePath, filePath);
    return { filePath, routePath, extension };
  });

  const astroRouteEntries = pageEntries.filter((entry) => entry.extension === '.astro');
  const mdRouteEntries = pageEntries.filter(
    (entry) => entry.extension === '.md' || entry.extension === '.mdx',
  );

  const socialPagesConfig = await loadSocialPagesConfig();
  validateAstroRoutes(astroRouteEntries, socialPagesConfig);

  const socialEntries = [];

  for (const entry of astroRouteEntries) {
    const pageConfig = socialPagesConfig[entry.routePath] ?? {};
    socialEntries.push(
      toSocialEntry({
        routePath: entry.routePath,
        sourcePath: entry.filePath,
        title: pageConfig.title,
        description: pageConfig.description,
        socialImage: pageConfig.socialImage,
        socialImageAlt: pageConfig.socialImageAlt,
      }),
    );
  }

  for (const entry of mdRouteEntries) {
    const fileContents = await fs.readFile(entry.filePath, 'utf8');
    const frontmatter = parseFrontmatter(fileContents, entry.filePath);
    socialEntries.push(
      toSocialEntry({
        routePath: entry.routePath,
        sourcePath: entry.filePath,
        title: frontmatter.title,
        description: frontmatter.description,
        socialImage: frontmatter.socialImage,
        socialImageAlt: frontmatter.socialImageAlt,
      }),
    );
  }

  const entriesNeedingGeneratedImages = socialEntries.filter((entry) => !entry.socialImage);
  const expectedSlugs = new Set(
    entriesNeedingGeneratedImages.map((entry) => routePathToImageSlug(entry.routePath)),
  );

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  await cleanupStaleImages(expectedSlugs);

  for (const entry of entriesNeedingGeneratedImages) {
    const slug = routePathToImageSlug(entry.routePath);
    const outputPath = path.join(OUTPUT_DIR, `${slug}.png`);
    const svg = createSocialSvg({
      title: entry.title,
      description: entry.description,
      routePath: entry.routePath,
    });
    const renderer = new Resvg(svg, {
      fitTo: {
        mode: 'width',
        value: IMAGE_WIDTH,
      },
    });
    const pngBytes = renderer.render().asPng();
    await fs.writeFile(outputPath, pngBytes);
  }

  console.log(
    `Generated ${entriesNeedingGeneratedImages.length} social thumbnail(s) in ${path.relative(ROOT_DIR, OUTPUT_DIR)}.`,
  );
  if (socialEntries.length !== entriesNeedingGeneratedImages.length) {
    console.log(
      `Skipped ${socialEntries.length - entriesNeedingGeneratedImages.length} page(s) with explicit socialImage overrides.`,
    );
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
