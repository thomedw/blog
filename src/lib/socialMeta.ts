interface ResolveSocialMetaInput {
  pathname: string;
  basePath?: string;
  site?: URL | string;
  title?: string;
  socialImage?: string;
  socialImageAlt?: string;
}

interface ResolvedSocialMeta {
  imageUrl: string;
  imageAlt: string;
  generatedImagePath: string;
}

const ABSOLUTE_URL_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//;

const ensureLeadingSlash = (path: string) => (path.startsWith('/') ? path : `/${path}`);

const removeTrailingSlashes = (path: string) => path.replace(/\/+$/, '');

const normalizePath = (path: string) => {
  const withLeadingSlash = ensureLeadingSlash(path || '/');
  const withoutTrailingSlash = removeTrailingSlashes(withLeadingSlash);
  return withoutTrailingSlash === '' ? '/' : withoutTrailingSlash;
};

export const normalizeBasePath = (basePath = '/') => {
  const normalized = normalizePath(basePath);
  return normalized === '/' ? '/' : `${normalized}/`;
};

export const stripBasePath = (pathname: string, basePath = '/') => {
  const normalizedPathname = normalizePath(pathname);
  const normalizedBasePath = normalizeBasePath(basePath);

  if (normalizedBasePath === '/') {
    return normalizedPathname;
  }

  const basePathWithoutTrailingSlash = normalizedBasePath.slice(0, -1);

  if (normalizedPathname === basePathWithoutTrailingSlash) {
    return '/';
  }

  if (normalizedPathname.startsWith(normalizedBasePath)) {
    const stripped = normalizedPathname.slice(normalizedBasePath.length);
    return stripped === '' ? '/' : `/${stripped}`;
  }

  return normalizedPathname;
};

export const routePathToImageSlug = (routePath: string) => {
  const normalizedRoutePath = normalizePath(routePath);

  if (normalizedRoutePath === '/') {
    return 'home';
  }

  const slug = normalizedRoutePath
    .slice(1)
    .replace(/\//g, '-')
    .replace(/[^a-zA-Z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  return slug || 'page';
};

const isAbsoluteUrl = (value: string) => ABSOLUTE_URL_PATTERN.test(value);

export const joinWithBasePath = (resourcePath: string, basePath = '/') => {
  const normalizedResourcePath = normalizePath(resourcePath);
  const normalizedBasePath = normalizeBasePath(basePath);

  if (normalizedBasePath === '/') {
    return normalizedResourcePath;
  }

  const basePathWithoutTrailingSlash = normalizedBasePath.slice(0, -1);
  if (
    normalizedResourcePath === basePathWithoutTrailingSlash ||
    normalizedResourcePath.startsWith(normalizedBasePath)
  ) {
    return normalizedResourcePath;
  }

  return `${normalizedBasePath}${normalizedResourcePath.slice(1)}`;
};

export const resolveSocialMeta = ({
  pathname,
  basePath = '/',
  site,
  title,
  socialImage,
  socialImageAlt,
}: ResolveSocialMetaInput): ResolvedSocialMeta => {
  const routePath = stripBasePath(pathname, basePath);
  const generatedImagePath = `/og/${routePathToImageSlug(routePath)}.png`;
  const configuredSocialImage = socialImage?.trim();
  const selectedImage = configuredSocialImage || generatedImagePath;

  if (isAbsoluteUrl(selectedImage)) {
    return {
      imageUrl: selectedImage,
      imageAlt:
        socialImageAlt?.trim() ||
        (title?.trim() ? `${title.trim()} social preview` : 'Social preview image'),
      generatedImagePath: joinWithBasePath(generatedImagePath, basePath),
    };
  }

  const normalizedSelectedImage = selectedImage.startsWith('/')
    ? selectedImage
    : `/${selectedImage}`;
  const imagePath = joinWithBasePath(normalizedSelectedImage, basePath);
  const imageUrl = site ? new URL(imagePath, site.toString()).toString() : imagePath;

  return {
    imageUrl,
    imageAlt:
      socialImageAlt?.trim() ||
      (title?.trim() ? `${title.trim()} social preview` : 'Social preview image'),
    generatedImagePath: joinWithBasePath(generatedImagePath, basePath),
  };
};
