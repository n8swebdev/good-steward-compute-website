<?php
/* Good Steward Compute — contact handler settings. Edit these, then upload. */
defined('GSC_CONTACT') or exit;

return [
  // Where enquiries are delivered.
  'to'          => 'rachel@goodstewardcompute.com',
  // Must be a mailbox on your own domain (create it in hPanel → Emails) or mail will be rejected as spoofed.
  'from'        => 'noreply@goodstewardcompute.com',
  'from_name'   => 'Good Steward Compute',
  'subject'     => 'Gridline enquiry',
  // The site that hosts the form. Visitors who land on this subdomain directly are sent here.
  'main_url'    => 'https://goodstewardcompute.com/',
  // Pages allowed to submit the form (exact origins: scheme + host, no trailing slash).
  // Add your tiny.host preview address here too if you want to test the form there.
  'allowed_origins' => [
    'https://goodstewardcompute.com',
    'https://www.goodstewardcompute.com',
  ],
  // Branded thank-you email sent to the visitor from the 'from' address. Set 'confirm' => false to turn it off.
  'confirm'          => true,
  'confirm_subject'  => 'Thank you for your submission',
  // Where a visitor's reply to the thank-you email goes. '' = to the noreply mailbox.
  'confirm_reply_to' => 'rachel@goodstewardcompute.com',
  // Public address of this folder, for the logo image in the email.
  'asset_url'        => 'https://contact.goodstewardcompute.com/',
  // Send through Google Workspace (recommended: your domain's mail lives at Google).
  // 'user' = the Workspace account that owns the noreply@ alias; 'pass' = a 16-character App Password for that account
  // (myaccount.google.com → Security → 2-Step Verification → App passwords). Leave 'user' empty to use the host's mail().
  'smtp' => [
    'host'   => 'smtp.gmail.com',
    'port'   => 587,          // or 465 with 'secure' => 'ssl'
    'secure' => 'tls',
    'user'   => '',           // e.g. 'nate@goodstewardcompute.com'
    'pass'   => '',           // the App Password, spaces optional
  ],
  // Submissions allowed per IP per hour.
  'rate_limit'  => 5,
  // Optional: also append each enquiry (JSON line) to this file as a backup. '' = off.
  // If you turn it on, use a path outside public_html, e.g. '/home/USER/gsc-enquiries.log'.
  'backup_log'  => '',
];
