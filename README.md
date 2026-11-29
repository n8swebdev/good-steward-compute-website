# Good Steward Compute — website source

The source of **www.goodstewardcompute.com**: the Gridline page (`index.html`, the front door) and the Journey
(`journey.html`, a ~92-second three.js film that hands over to the Gridline page). One command turns it into the
finished site (`dist/`) that goes to Hostinger.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Once: installs the one tool the build needs (esbuild). Needs Node.js 18 or newer. |
| `npm run build` | Builds the finished site into `dist/`. |
| `npm run dev` | Builds, then serves `dist/` at http://localhost:8080. |
| `npm run zip` | Builds, then packs `dist/` into `good-steward-compute-upload.zip` for a by-hand upload. |

During development the pages also run straight from `site/` with any static server (they use an import map for
three.js); the build bundles the scripts and removes that map.

## Publishing

Through GitHub (DEPLOY.md): a push to `main` previews; a run of the Deploy workflow with mode `deploy` goes live,
backs up the server first and saves the version as a Release. By hand, if GitHub isn't an option: `npm run zip`,
upload the zip to `public_html` in hPanel's File Manager, extract it there, delete the zip.

## What's where

| Folder | |
|---|---|
| `site/` | The website: pages, styles, fonts, scripts (`js/main.js` = Journey, `js/gridline.js` = Gridline page, `js/scenes/` = the film's scenes, `js/vendor/` = three.js r169), share image, `.htaccess`, `404.html`. |
| `contact/` | The contact form handler for contact.goodstewardcompute.com (PHP). **Not deployed by the workflow**: uploaded by hand. Its `config.php` holds the mail password and is never committed; `config.example.php` is the template. |
| `docs/build-copy-docs.js` | Makes the Word copy document (every line of the site), with the `docx` npm package. |
| `brand/linkedin-kit/build.py` | Renders the LinkedIn cover, logo, post images and carousel (Playwright). |
| `assets/` | Share image and small logos. The full logo kit and LinkedIn kit are kept as downloads, not here. |
| `variants/` | The retired full-length Gridline page, kept for reference. |

The rules for the copy and the brand are in CLAUDE.md. Read them before changing any wording.
