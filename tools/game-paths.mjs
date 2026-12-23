// Keep Vite, the local test server and the website release tools in sync.
import pkg from '../package.json' with { type: 'json' };

function paths(slug) {
  return { slug, route: '/' + slug, page: slug + '.html', assets: 'assets/' + slug };
}

export const game = paths(pkg.name);
// Existing bookmarks and tabs opened before the move still use these URLs.
export const legacy = paths('fourth-wing');
export const referencesGame = value => value.includes(game.slug) || value.includes(legacy.slug);
export const pageSuffixes = ['', '/', '.html', '.html/'];
export const redirects = [
  ...pageSuffixes.map(suffix => ({ source: legacy.route + suffix, destination: game.route, permanent: true })),
  { source: '/' + legacy.assets + '/:path*', destination: '/' + game.assets + '/:path*', permanent: true }
];
