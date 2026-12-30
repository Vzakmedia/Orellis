export const siteOrigin = 'https://www.orellis.org';
const organization = 'Orellis Group LLC';
const brand = 'Orellis Care Partners';

type SeoPage = { title: string; description?: string; canonical?: string; image?: string };

function publicPage(canonical: string, title: string, description: string, image: string): SeoPage {
 return { canonical, title, description, image: `/images/website/${image}` };
}

const home = publicPage('/', `Maryland Healthcare Staffing & Home Care | ${organization}`,
 'Explore healthcare staffing for Maryland facilities, home care inquiries for families, and recruitment for care professionals with Orellis.', 'orellis-homepage-team.webp');
const pages = new Map<string, SeoPage>([
 ['/', home],
 ['/website', home],
 ['/website/about', publicPage('/website/about', `About ${organization} | Maryland Staffing & Home Care`,
  'Learn about Orellis Group LLC, its Maryland healthcare staffing and home care divisions, and how to contact the team.', 'orellis-about-team.webp')],
 ['/website/facilities', publicPage('/website/facilities', `Healthcare Staffing for Maryland Facilities | ${organization}`,
  'Ask Orellis about RN, LPN, CNA, GNA, and CMT coverage for Maryland healthcare facilities. Learn what to share when requesting staffing.', 'orellis-facilities-team.webp')],
 ['/website/careers', publicPage('/website/careers', `Healthcare Careers in Maryland | ${organization}`,
  'Explore Maryland healthcare staffing career inquiries for RNs, LPNs, CNAs, GNAs, and CMTs. Learn about recruitment and credential review.', 'orellis-careers-team.webp')],
 ['/website/home-care', publicPage('/website/home-care', `Home Care for Maryland Families | ${organization}`,
  'Ask about companionship, daily living support, and personal care in Maryland. Learn what families can expect from a home care assessment.', 'orellis-home-care-hero.webp')],
 ['/website/app', publicPage('/website/app', `Orellis Care Partners App | Care & Staffing Workspace`,
  'Explore the Orellis web app for care professionals, families, and facility partners. Learn what your workspace offers and how to sign in.', 'technology-showcase.webp')],
 ['/website/privacy', { title: `Privacy Notice | ${brand}` }],
 ['/website/terms', { title: `Terms & Conditions | ${brand}` }],
 ['/workspace', { title: `Sign in | ${brand}` }],
 ['/demo', { title: `Sample Workspace | ${brand}` }],
 ['/agencies/demo', { title: `Sample Agency Workspace | ${brand}` }],
 ['/gusto/callback', { title: `Account Connection | ${brand}` }],
]);
const fallback: SeoPage = { title: brand };
const notFound: SeoPage = { title: `Page not found | ${organization}` };
export const seoPaths = [...pages.keys()];
const canonicalPaths = [...new Set([...pages.values()].flatMap(page => page.canonical ? [page.canonical] : []))];

export function isRootSignInCallback(pathname: string, search: string, hash = '') {
 if (pathname !== '/') return false;
 const tokens = new URLSearchParams(hash.slice(1));
 return new URLSearchParams(search).has('code') || (tokens.has('access_token') && tokens.has('refresh_token'));
}

export function isPublicNotFound(pathname: string) {
 const path = pathname.replace(/\/$/, '');
 return path === '/404.html' || (path.startsWith('/website/') && path !== '/website/sms-consent' && !pages.has(path));
}

export function resolveSeoPage(pathname: string, search = '', hash = ''): SeoPage {
 if (isRootSignInCallback(pathname, search, hash)) return fallback;
 if (isPublicNotFound(pathname)) return notFound;
 return pages.get(pathname.replace(/\/$/, '') || '/') ?? fallback;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character => ({
 '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] ?? character));

export function renderSeoHead(page: SeoPage, indexing: boolean) {
 const meta = (key: string, name: string, value: string) => `<meta data-orellis-seo ${key}="${name}" content="${escapeHtml(value)}">`;
 const tags = [
  `<title data-orellis-seo>${escapeHtml(page.title)}</title>`,
  meta('name', 'robots', page.canonical && indexing ? 'index, follow' : 'noindex, nofollow'),
 ];
 if (page.canonical) {
  const url = `${siteOrigin}${page.canonical}`;
  tags.push(`<link data-orellis-seo rel="canonical" href="${url}">`,
   meta('property', 'og:type', 'website'), meta('property', 'og:site_name', brand),
   meta('property', 'og:url', url), meta('property', 'og:title', page.title),
   meta('name', 'twitter:title', page.title));
  if (page.description) tags.push(meta('name', 'description', page.description),
   meta('property', 'og:description', page.description), meta('name', 'twitter:description', page.description));
  if (page.image) tags.push(meta('property', 'og:image', siteOrigin + page.image),
   meta('name', 'twitter:card', 'summary_large_image'), meta('name', 'twitter:image', siteOrigin + page.image));
  if (page.canonical === '/') {
   const data = { '@context': 'https://schema.org', '@type': 'Organization', name: organization, alternateName: brand,
    url: siteOrigin, logo: `${siteOrigin}/images/orellis-icon-512.png` };
   tags.push(`<script data-orellis-seo type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
  }
 }
 return tags.join('\n    ');
}

export function seoSitemap() {
 return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${canonicalPaths.map(path => `  <url><loc>${siteOrigin}${path}</loc></url>`).join('\n')}\n</urlset>\n`;
}

export function seoRobots(indexing: boolean) {
 // Allow fetching noindex pages after launch so crawlers can actually read the directive.
 return indexing ? `User-agent: *\nAllow: /\nSitemap: ${siteOrigin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n';
}
