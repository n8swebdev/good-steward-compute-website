# Moving www.goodstewardcompute.com from tiny.host to Hostinger

What moves: only the public website. Email (Google Workspace), contact.goodstewardcompute.com and
stats.goodstewardcompute.com stay exactly as they are. The DNS stays where it is; only the records that point the
website at tiny.host change. Both page addresses stay the same (`/` and `/journey.html`), so links and LinkedIn posts
keep working.

A bonus: tiny.host currently replaces the page's own title and share card with another site's (it serves
"i-n8 — Web Design by Nate" and the i-n8 image). On Hostinger the page's own title and Gridline share card are
served as written.

Plan on about an hour, at a quiet time. For a few minutes while DNS switches, some visitors may still reach
tiny.host, so leave the tiny.host site up until the end.

---

## A. Before you start (5 minutes)

1. Open the DNS settings for goodstewardcompute.com, wherever they're managed (Namecheap → Domain List →
   goodstewardcompute.com → Advanced DNS, if it's set up like btc-strategy.com; or hPanel → Domains → DNS records).
   **Take a screenshot of every record.** This is your way back if anything goes wrong.
2. Find the records that send the website to tiny.host. Usually two:
   - host **`www`**: a CNAME pointing to something with *tiiny* in it, and
   - host **`@`**: an A record, an ALIAS record, or a *URL Redirect Record*.

   Everything else stays untouched, in particular:
   - **MX** records (Google mail)
   - **TXT** on `@` starting `v=spf1`, TXT on `google._domainkey` (DKIM), TXT on `_dmarc`, any
     `google-site-verification` TXT
   - the **`contact`** and **`stats`** records
3. Optional, a day ahead: set the TTL of the `@` and `www` records to 5 minutes, so the switch takes effect faster.

## B. Set up the site on Hostinger (15 minutes)

4. **hPanel → Websites.** goodstewardcompute.com may already be listed (because of the contact and stats
   subdomains); open it. If not: **Add website** → *use an existing domain* → `goodstewardcompute.com`.
   - If hPanel offers to change the domain's nameservers or to point the domain for you, **skip that**.
   - If it offers Hostinger email for the domain, **decline**: the mail is Google Workspace.
5. Note the website's **IP address** (its dashboard, under *DNS / Nameservers* or *Plan details*). It's probably the
   same IP as the `contact` record.
6. Do the one-time setup in DEPLOY.md (deploy key and the four GitHub secrets), then ask Claude to run the
   Deploy workflow with mode `deploy`. It puts the site in `public_html` (and backs up what was there).
   - In File Manager, delete Hostinger's placeholder files if there are any (`default.php`, `index.php`). Do **not**
     delete the folders for contact or stats if any of them happen to live in here (they normally live in their
     own folders under `domains/`).
7. **Preview before switching.** In the website's dashboard, use **Preview website** (a temporary address).
   Check the Gridline page, the Journey (with sound), and a made-up address (it should show the "isn't on the
   grid" page). The contact form and the statistics will **not** work on the preview address. That's expected:
   they only accept goodstewardcompute.com.

## C. Switch (5 minutes, then waiting)

8. **DNS:**
   - Delete the tiny.host records for `@` and `www` from step 2 (including a URL Redirect Record on `@` if there is
     one).
   - Add **A Record**, host `@`, value = the Hostinger IP from step 5.
   - Add **CNAME Record**, host `www`, value `goodstewardcompute.com.`
   - If there's a wildcard record (host `*`) left over from tiny.host, delete it.
   - Save. Touch nothing else.
9. Wait until https://dnschecker.org shows the Hostinger IP for `goodstewardcompute.com` and
   `www.goodstewardcompute.com` (often 5–30 minutes).
10. **hPanel → Security → SSL** → install the free certificate for goodstewardcompute.com (it covers www as well).
    Wait until it shows *Active*. Until then, browsers may show a security warning. This is the only rough minute
    or two of the move.

## D. Check (10 minutes)

11. Ask Claude to run the Deploy workflow in `preview` mode: its last step checks the live site and DNS and lists
    anything wrong. Or by hand, in a private window:
    - [ ] `goodstewardcompute.com` → ends up at `https://www.goodstewardcompute.com/`
    - [ ] the browser tab says "Good Steward Compute — Gridline" (not i-n8)
    - [ ] the Journey plays, and at the end hands over to the Gridline page
    - [ ] `www.goodstewardcompute.com/no-such-page` → the "isn't on the grid" page
12. **Contact form:** send a real enquiry from an address other than rachel@. The enquiry should arrive at rachel@
    and the thank-you at the address you used.
13. **Statistics:** open stats.goodstewardcompute.com. Your test visit should show for today (unless that browser
    is set to `?stats=ignore`).
14. **Email:** send an email to rachel@goodstewardcompute.com from an outside address and check it arrives.
15. **LinkedIn:** paste https://www.goodstewardcompute.com into linkedin.com/post-inspector to refresh the share
    card. It should now show the Gridline image and title.

## E. Afterwards

16. **Keep tiny.host up for two days**, then remove the custom domain from the tiny.host project and delete the
    project.
17. From now on, every change goes through the repository (DEPLOY.md).

## If something goes wrong

- **The whole site shows "500 Internal Server Error"**: Hostinger rejected a line in `.htaccess`. Rename
  `.htaccess` to `htaccess-off.txt` in File Manager (the site then works, without the redirects), and send the
  error from hPanel → Advanced → *Error logs*.
- **The form says it couldn't reach the server**: the page's address isn't `https://www.goodstewardcompute.com`
  or `https://goodstewardcompute.com`, the only two the contact handler accepts (its config.php,
  `allowed_origins`). On the real address after the switch it works.
- **To undo the move:** put back the DNS records from your screenshot (step 1). tiny.host still has the site until
  step 16.
