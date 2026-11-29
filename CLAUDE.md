# Good Steward Compute website: rules for Claude

www.goodstewardcompute.com. `site/index.html` is the Gridline page (the front door); `site/journey.html` is the
Journey, a ~92 s three.js film (r169, `site/js/vendor`) that ends on a frame identical to the Gridline hero and
hands over to it. Design history and decisions: the "Good Steward Compute" Claude project
(landing-scene-design-notes.md, good-steward-standard-names.md).

## Deploying

- A push to `main` only previews (the workflow builds, checks and shows what would change). **Going live is a
  manual run of the Deploy workflow with mode `deploy`, started only after the owner approves.** Never deploy on
  your own initiative.
- Never edit files on the server by hand or over SSH, except to restore a backup the owner asked for.
- The workflow never touches contact.goodstewardcompute.com (the `contact/` handler is uploaded by hand) or stats.
- `contact/config.php` holds a Google App Password. It is never committed; `config.example.php` is the template.

## Brand

- Good Steward Compute stands alone. Never name or link the owners' other companies (BTC Strategy, BTC
  Management, i-n8) anywhere in the site, its files, comments, metadata or share images. The workflow fails the
  build if one appears.
- "Good Steward Compute" is always one font, one style, one colour (DM Sans 500). Palette: navy #080f24 / #0f193c,
  gold #daa520, cream #f5f0e8, slate #8a9ab5. Fonts: DM Sans, DM Mono, Cormorant Garamond italic for the gold
  emphasis.

## Copy rules (agreed with the partner and the ISO; each one came from a real review)

- No fees, costs, deposits or "no cost" labels. Commercial detail sits behind the mutual NDA.
- No promise that a community will accept or keep a project (legal exposure). No "live model" claims: the map and
  the figures in the film are illustrative.
- Never say larger loads can be assembled by combining several sub-20 MW positions. Form hint: "Fast-track
  positions are sub-20 MW; larger loads call for a longer implementation strategy."
- The NDA appears as a step (How it works, step 02), never as the first ask. Thank-you messages don't mention it.
- "Our team", not a named role, for who replies.
- The "X, not Y" construction only where the contrast is the story (the 01 headline). Aim for condensed value.
- The Good Steward Standard, as named since 19 Nov 2026 (ISO feedback): 01 Ratepayer Protection (never
  "Marginal") · 02 Firm Cost Responsibility · 03 Grid-Responsive Curtailment · 04 Ride-Through & Power Quality ·
  05 Water & Noise Stewardship · 06 Community Partnership · 07 Queue Integrity · 08 End-of-Life & Decommissioning.
- Partner approval: wording changes go to the owner first; the partner approves before they go live.

## Engineering

- Check a change in a browser before pushing, on a phone-sized viewport too. `?still=<p>` renders the Journey at
  progress p (window.__renderAt, window.__programs). The shader program count must stay constant (69) through the
  whole film: a new material needs adding to the warm-up, or the film stalls mid-way when it first appears.
- three.js comes from `site/js/vendor` (also in the build). Don't change its version casually.
- After a change to wording, regenerate the Word copy document (`docs/build-copy-docs.js`), and the LinkedIn
  graphics (`brand/linkedin-kit/build.py`) if they show the same words.
