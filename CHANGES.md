# Changes

## 28 Nov 2026: moved to GitHub, deployed to Hostinger
- The site's source is in this repository; deploys go through GitHub Actions (DEPLOY.md). Replaces the tiny.host
  zip packages (last one: v35).
- New: `build.mjs` (esbuild; three.js bundled from `site/js/vendor`), `.htaccess` (goodstewardcompute.com → www,
  https, /journey → /journey.html, caching), a branded 404 page, robots.txt and sitemap.xml.
- Removed a comment in the stylesheet that named another company.
