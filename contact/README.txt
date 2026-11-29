Good Steward Compute — contact handler (contact.goodstewardcompute.com)

The form now lives at the bottom of the Gridline page. This subdomain only receives submissions and emails them to
the team (rachel@); anyone who visits it directly is sent to the Gridline page's form.

Your domain's email lives at Google Workspace, so this handler sends through Google, not through Hostinger's mail.

A. DNS and Hostinger (once)
1. MX records must point to Google. Wherever goodstewardcompute.com's DNS is managed (hPanel → Domains → DNS records
   if it's at Hostinger), the MX records should be Google's (smtp.google.com, or ASPMX.L.GOOGLE.COM and its ALT
   servers). If creating a Hostinger mailbox changed them to mx1/mx2.hostinger.com, put Google's back right away,
   or mail for everyone at the domain is going to Hostinger.
2. Delete the noreply@ mailbox you made in hPanel → Emails, so Hostinger stops treating the domain's mail as its own.
3. SPF: there must be exactly one TXT record starting "v=spf1". For Google only:  v=spf1 include:_spf.google.com ~all
4. DKIM: Google Admin console → Apps → Google Workspace → Gmail → Authenticate email → Generate new record, add the
   TXT record it shows to DNS, then press Start authentication.

B. Google account for sending
5. The noreply@ alias belongs to one Workspace user. Ideally not Rachel's account, so enquiries don't come
   "from herself". Sign in as that user:
   - turn on 2-Step Verification (myaccount.google.com → Security);
   - create an App Password (myaccount.google.com → Security → App passwords), named e.g. "Gridline form";
   - in Gmail → Settings → Accounts → "Send mail as", make sure noreply@goodstewardcompute.com is listed
     (add it if not). Otherwise Google replaces the From address with the account's own.
6. Copy config.example.php to config.php (config.php is never kept in GitHub: it holds the App Password).
   In config.php → 'smtp': set 'user' to that account's address and 'pass' to the App Password.
   config.php is blocked from the web by .htaccess. The App Password can be revoked at any time without
   changing the account's real password.

C. Upload and test
7. FTP everything in this zip into the subdomain's folder (hPanel → Websites shows it, usually something like
   domains/contact.goodstewardcompute.com/public_html), keeping data/ and the hidden .htaccess files
   (FileZilla: Server → Force showing hidden files). data/ must be writable (755).
8. SSL must be active for contact.goodstewardcompute.com (hPanel → Security → SSL).
9. Check: https://contact.goodstewardcompute.com redirects to the Gridline form; .../config.php says Forbidden.
10. Send a test from the Gridline page: Rachel gets the enquiry, the visitor gets the thank-you. If the form says it
   couldn't send, the reason is in hPanel's PHP error log ("GSC contact SMTP: ..."), usually a mistyped App Password.
   allowed_origins: if you test on a tiny.host preview address, add it there first.

Thank-you email: after an enquiry reaches Rachel, the visitor gets a branded confirmation from noreply@
("Thank you for your submission. We will be in touch soon."). It greets them by first name, never repeats anything
else they typed, and goes to each address at most once a day. If they reply to it, the reply goes to
rachel@goodstewardcompute.com ('confirm_reply_to' in config.php; set it to '' to send replies to noreply@ instead).
Turn it off with 'confirm' => false. The logo in the email is email-logo.png in this folder; keep it uploaded.

Protection: only your site's pages may submit (CORS origin check), a signed timing token, a hidden honeypot,
5 submissions per IP per hour, and header-injection-safe fields. Works without JavaScript too (plain form post
with a simple thank-you page). Requires PHP 8.0+.
