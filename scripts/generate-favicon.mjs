import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_SVG_PATH = path.join(ROOT_DIR, 'src', 'assets', 'favicon-ts.svg');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', '__generated', 'favicon');

const PNG_TARGETS = [
  { size: 16, fileName: 'favicon-16x16.png' },
  { size: 32, fileName: 'favicon-32x32.png' },
  { size: 180, fileName: 'apple-touch-icon.png' },
  { size: 192, fileName: 'android-chrome-192x192.png' },
  { size: 512, fileName: 'android-chrome-512x512.png' },
];

const MANIFEST_FILE_NAME = 'site.webmanifest';
const ICO_FILE_NAME = 'favicon.ico';
const SVG_OUTPUT_FILE_NAME = 'favicon.svg';

const ensureOutputDirectory = async () => {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
};

const renderPng = (svgSource, size) => {
  const renderer = new Resvg(svgSource, {
    fitTo: {
      mode: 'width',
      value: size,
    },
  });
  return renderer.render().asPng();
};

const writeManifest = async () => {
  const manifest = {
    name: 'Thomas Edwin Santosa Blog',
    short_name: 'TES Blog',
    description: 'Software engineering notes, demos, and deep dives.',
    icons: [
      {
        src: './android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: './android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
    theme_color: '#ff6b35',
    background_color: '#f8f5ef',
    display: 'standalone',
  };

  const outputPath = path.join(OUTPUT_DIR, MANIFEST_FILE_NAME);
  await fs.writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return outputPath;
};

const generate = async () => {
  await ensureOutputDirectory();

  const svgSource = await fs.readFile(SOURCE_SVG_PATH, 'utf8');

  const generatedFiles = [];
  const pngOutputPaths = new Map();

  for (const target of PNG_TARGETS) {
    const png = renderPng(svgSource, target.size);
    const outputPath = path.join(OUTPUT_DIR, target.fileName);
    await fs.writeFile(outputPath, png);
    pngOutputPaths.set(target.size, outputPath);
    generatedFiles.push(outputPath);
  }

  const icoBuffer = await pngToIco([
    pngOutputPaths.get(16),
    pngOutputPaths.get(32),
  ]);
  const icoPath = path.join(OUTPUT_DIR, ICO_FILE_NAME);
  await fs.writeFile(icoPath, icoBuffer);
  generatedFiles.push(icoPath);

  const svgOutputPath = path.join(OUTPUT_DIR, SVG_OUTPUT_FILE_NAME);
  await fs.writeFile(svgOutputPath, svgSource);
  generatedFiles.push(svgOutputPath);

  const manifestPath = await writeManifest();
  generatedFiles.push(manifestPath);

  const relativePaths = generatedFiles
    .map((filePath) => path.relative(ROOT_DIR, filePath))
    .sort();

  for (const filePath of relativePaths) {
    console.log(`generated: ${filePath}`);
  }
};

generate().catch((error) => {
  console.error(
    `favicon generation failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
