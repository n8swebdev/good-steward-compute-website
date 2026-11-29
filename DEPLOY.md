# Deploying www.goodstewardcompute.com

The site goes to Hostinger from GitHub Actions over SSH, the same way as www.btc-strategy.com.

- **A push to `main` only previews**: the site is built and checked, and the run shows what would change on the
  server. Nothing changes.
- **Going live is always a separate, deliberate step**: Actions → Deploy → Run workflow → mode `deploy`
  (Claude starts it once the owner approves). It backs up the server folder, copies the files, and saves the
  version as a Release.

## Every version, downloadable

- **Each live version** is a GitHub Release named "Live <date and time>" (repository page → *Releases*), kept
  forever, with two downloads: `good-steward-compute-source_<date>.zip` (the editable source at that moment) and
  `good-steward-compute-upload_<date>.zip` (the exact files that went live: extract into public_html to put that
  version back by hand).
- **Every run**, previews included, also has both zips under *Artifacts* on its run page (kept 90 days).

Every run ends with a check of the live site: which server answers (Hostinger or the old tiny.host), the SSL
certificate, the redirects (goodstewardcompute.com → www, http → https, /journey → /journey.html), the branded 404
page, the page's own title and share image (tiny.host used to replace them with another site's), whether the live
site is this version, and the public DNS records (the website, contact, stats, and mail: MX, SPF, DKIM, DMARC, and
any leftover wildcard record). Problems show as yellow warnings on the run page.

## What a deploy does, and never does

- Builds from the source (`npm run build`) and checks the result: every file a page or stylesheet asks for is
  present, the scripts' three.js chunk is present, no project or secret files are in the public folder, no other
  company of the owners is named or linked anywhere in it, and no retired wording has come back (CLAUDE.md).
- Backs up `~/domains/goodstewardcompute.com/public_html` to `~/gsc-backups/deploys/site-<date>.tgz` (newest 10 kept).
- Sends the new three.js chunk, styles, fonts and images first, then the two page scripts, the pages and
  `.htaccess`, so a visitor never gets a page whose files haven't arrived.
- **Never deletes anything on the server.** Files only the server has (older chunks) are listed and left alone.
- Touches only the website's own folder: never contact.goodstewardcompute.com, stats, or mail.

## One-time setup

1. **The repository**: `n8swebdev/good-steward-compute-website` (private), with this source in it.
2. **A deploy key** (Windows, PowerShell):
   ```
   ssh-keygen -t ed25519 -C "gsc-deploy" -f "$env:USERPROFILE\gsc-deploy-key"
   ```
   Press Enter twice (no passphrase).
   - **hPanel → Advanced → SSH Access → SSH keys → Add SSH key**: paste the output of
     `Get-Content "$env:USERPROFILE\gsc-deploy-key.pub"`.
   - **GitHub → good-steward-compute-website → Settings → Secrets and variables → Actions → New repository secret**:

     | Secret | Value |
     |---|---|
     | `SSH_HOST` | the IP address in hPanel → SSH Access |
     | `SSH_PORT` | the port shown there (usually `65002`) |
     | `SSH_USER` | the username shown there |
     | `SSH_PRIVATE_KEY` | `Get-Content "$env:USERPROFILE\gsc-deploy-key" -Raw \| Set-Clipboard`, then paste |

   - Then delete both key files:
     `Remove-Item "$env:USERPROFILE\gsc-deploy-key", "$env:USERPROFILE\gsc-deploy-key.pub"`

   If goodstewardcompute.com is in the same Hostinger account as btc-strategy.com, the SSH host, port and user are
   the same as that repository's; the key should still be its own.
3. **One deployer only.** From now on, changes go through this repository. A file edited in File Manager is
   overwritten by the next deploy unless the same change is made here.

## Undo

Each deploy's backup is in `~/gsc-backups/deploys/`. To put one back, over SSH (or ask Claude):

```
cd ~/domains/goodstewardcompute.com/public_html
tar xzf ~/gsc-backups/deploys/site-YYYYMMDD-HHMMSS.tgz
```
