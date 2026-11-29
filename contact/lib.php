<?php
declare(strict_types=1);
/* Good Steward Compute — contact handler: shared validation, anti-abuse and mail. */
defined('GSC_CONTACT') or exit;

function gsc_config(): array {
  $C = require __DIR__ . '/config.php';
  if (is_file(__DIR__ . '/config.local.php')) $C = array_replace($C, require __DIR__ . '/config.local.php');   // optional, for testing
  return $C;
}
const GSC_WHO = ['developer' => 'Developer or operator', 'enterprise' => 'Hyperscaler or enterprise', 'capital' => 'Capital partner', 'utility' => 'Utility or grid operator', 'public' => 'Community or public official', 'other' => 'Something else'];
const GSC_LOAD = ['lt5' => 'Under 5 MW', '5-20' => '5–20 MW', '20-100' => '20–100 MW', '100+' => '100 MW +', 'unsure' => 'Not sure yet'];
const GSC_WHEN = ['6m' => 'Within 6 months', '12m' => '6–12 months', '12m+' => '12 months +', 'exploring' => 'Exploring'];

function gsc_clean(string $k, int $max): string {
  $v = trim((string)($_POST[$k] ?? ''));
  $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v) ?? '';
  return mb_substr($v, 0, $max);
}
function gsc_oneline(string $s): string { return trim(preg_replace('/[\r\n]+/', ' ', $s) ?? ''); }

/** Signing secret for the anti-bot timing token (generated once, kept out of the web root's reach by .htaccess). */
function gsc_secret(): string {
  $f = __DIR__ . '/data/secret.key';
  if (!is_file($f)) { @file_put_contents($f, bin2hex(random_bytes(32)), LOCK_EX); @chmod($f, 0600); }
  return (string)@file_get_contents($f) ?: 'fallback-' . __DIR__;
}
function gsc_token(): string { $t = (string)time(); return $t . '.' . hash_hmac('sha256', $t, gsc_secret()); }
/** 'ok' | 'missing' | 'bad' */
function gsc_check_token(string $tok): string {
  if ($tok === '') return 'missing';
  [$t, $sig] = array_pad(explode('.', $tok, 2), 2, '');
  if (!ctype_digit($t) || !hash_equals(hash_hmac('sha256', $t, gsc_secret()), $sig)) return 'bad';
  $age = time() - (int)$t; return ($age >= 3 && $age <= 7200) ? 'ok' : 'bad';
}

function gsc_rate_ok(array $C, bool $record = false): bool {
  $f = __DIR__ . '/data/rate.json'; $rl = is_file($f) ? (json_decode((string)@file_get_contents($f), true) ?: []) : [];
  $key = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '0'); $now = time();
  foreach ($rl as $k => $ts) { $rl[$k] = array_values(array_filter((array)$ts, fn($t) => $t > $now - 3600)); if (!$rl[$k]) unset($rl[$k]); }
  $ok = count($rl[$key] ?? []) < (int)$C['rate_limit'];
  if ($record) { $rl[$key][] = $now; @file_put_contents($f, json_encode($rl), LOCK_EX); }
  return $ok;
}

/** Validate the posted form. Returns [values, errors]. */
function gsc_validate(): array {
  $v = [
    'name' => gsc_oneline(gsc_clean('name', 120)), 'company' => gsc_oneline(gsc_clean('company', 160)), 'role' => gsc_oneline(gsc_clean('role', 120)),
    'email' => gsc_oneline(gsc_clean('email', 200)), 'phone' => gsc_oneline(gsc_clean('phone', 40)),
    'who' => gsc_clean('who', 20), 'load' => gsc_clean('load', 20), 'when' => gsc_clean('when', 20),
    'regions' => gsc_oneline(gsc_clean('regions', 200)), 'message' => gsc_clean('message', 4000), 'consent' => isset($_POST['consent']),
  ];
  $e = [];
  if ($v['name'] === '') $e['name'] = 'Please tell us your name.';
  if ($v['company'] === '') $e['company'] = 'Please tell us your organisation.';
  if (!filter_var($v['email'], FILTER_VALIDATE_EMAIL)) $e['email'] = 'Please enter a valid email address.';
  if ($v['phone'] !== '' && !preg_match('/^[0-9+().\-\s]{7,40}$/', $v['phone'])) $e['phone'] = 'That phone number doesn’t look right.';
  if (!isset(GSC_WHO[$v['who']])) $e['who'] = 'Please choose the closest fit.';
  if ($v['load'] !== '' && !isset(GSC_LOAD[$v['load']])) $v['load'] = '';
  if ($v['when'] !== '' && !isset(GSC_WHEN[$v['when']])) $v['when'] = '';
  if (!$v['consent']) $e['consent'] = 'Please confirm we may contact you.';
  return [$v, $e];
}

function gsc_send(array $C, array $v): bool {
  $lines = [
    'New Gridline enquiry', str_repeat('—', 32), '',
    'Name:      ' . $v['name'], 'Company:   ' . $v['company'], 'Role:      ' . ($v['role'] ?: '—'),
    'Email:     ' . $v['email'], 'Phone:     ' . ($v['phone'] ?: '—'), '',
    'Describes: ' . GSC_WHO[$v['who']], 'Load:      ' . ($v['load'] ? GSC_LOAD[$v['load']] : '—'),
    'Timeline:  ' . ($v['when'] ? GSC_WHEN[$v['when']] : '—'), 'Regions:   ' . ($v['regions'] ?: '—'), '',
    'Message:', ($v['message'] ?: '—'), '', str_repeat('—', 32),
    'Sent ' . gmdate('D j M Y H:i') . ' UTC from the Gridline page',
  ];
  $subject = '=?UTF-8?B?' . base64_encode($C['subject'] . ' — ' . $v['company'] . ($v['load'] ? ' · ' . GSC_LOAD[$v['load']] : '')) . '?=';
  $headers = [
    'From' => '=?UTF-8?B?' . base64_encode($C['from_name']) . '?= <' . $C['from'] . '>',
    'Reply-To' => '=?UTF-8?B?' . base64_encode($v['name']) . '?= <' . $v['email'] . '>',
    'MIME-Version' => '1.0', 'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => '8bit', 'X-Mailer' => 'GSC-Contact',
  ];
  $ok = gsc_mail($C, $C['to'], $subject, implode("\r\n", $lines), $headers);
  if ($C['backup_log']) @file_put_contents($C['backup_log'], json_encode(['t' => gmdate('c'), 'sent' => $ok] + $v, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
  return $ok;
}


/* ---------------- confirmation email to the visitor ----------------
   Sent from the noreply mailbox after the enquiry reaches the team. It never repeats what the visitor
   typed (beyond a plain first name), so the form can't be used to deliver someone else's text to a stranger's inbox,
   and each address gets at most one confirmation a day. */
function gsc_first_name(string $name): string {
  if (preg_match('~https?:|www\.|@|\.[a-z]{2,}\b~i', $name)) return '';   // anything link-like: no greeting by name
  $first = explode(' ', trim($name))[0] ?? '';
  return preg_match("/^\p{L}[\p{L}'’\-]{0,29}$/u", $first) ? $first : '';
}
function gsc_confirm_ok(string $email): bool {
  $f = __DIR__ . '/data/confirm.json'; $seen = is_file($f) ? (json_decode((string)@file_get_contents($f), true) ?: []) : [];
  $now = time(); $seen = array_filter($seen, fn($t) => $t > $now - 86400);
  $key = hash('sha256', strtolower(trim($email)));
  if (isset($seen[$key])) return false;
  $seen[$key] = $now; @file_put_contents($f, json_encode($seen), LOCK_EX);
  return true;
}
function gsc_confirm_html(array $C, string $first): string {
  $h = fn($s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
  $site = $h(rtrim($C['main_url'], '/') . '/'); $logo = $h(rtrim($C['asset_url'], '/') . '/email-logo.png');
  $hello = $first !== '' ? $h($first) . ', thank you' : 'Thank you';
  $sans = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif";
  $serif = "font-family:Georgia,'Times New Roman',serif";
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    . '<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"><title>Thank you</title><style>@media (max-width:480px){.px{padding-left:24px!important;padding-right:24px!important}.h1{font-size:28px!important;line-height:34px!important}.h2{font-size:22px!important;line-height:29px!important}}</style></head>'
    . '<body style="margin:0;padding:0;background:#060b1c;">'
    . '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Our team is reviewing your message now and will be in touch soon.</div>'
    . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#060b1c;"><tr><td align="center" style="padding:32px 16px;">'
    . '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#080f24;border:1px solid #1c2747;">'
    // gold rule + header
    . '<tr><td style="height:3px;line-height:3px;font-size:0;background:#daa520;">&nbsp;</td></tr>'
    . '<tr><td class="px" style="padding:28px 40px 0 40px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
    . '<td style="vertical-align:middle;padding-right:12px;"><img src="' . $logo . '" width="32" height="32" alt="" style="display:block;border:0;"></td>'
    . '<td style="vertical-align:middle;' . $sans . ';font-size:17px;color:#f5f0e8;font-weight:500;letter-spacing:-0.2px;">Good Steward Compute</td>'
    . '</tr></table></td></tr>'
    // message
    . '<tr><td class="px" style="padding:56px 40px 0 40px;' . $sans . ';font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#daa520;">Gridline &nbsp;&middot;&nbsp; Received</td></tr>'
    . '<tr><td class="px h1" style="padding:16px 40px 0 40px;' . $sans . ';font-size:34px;line-height:40px;font-weight:700;letter-spacing:-0.8px;color:#f5f0e8;">' . $hello . ' for your submission.</td></tr>'
    . '<tr><td class="px h2" style="padding:6px 40px 0 40px;' . $serif . ';font-style:italic;font-size:26px;line-height:34px;color:#daa520;">Our team is reviewing your message now and will be in touch soon.</td></tr>'
    . '<tr><td class="px" style="padding:28px 40px 0 40px;' . $sans . ';font-size:16px;line-height:26px;color:#c9c6c0;">Have a great day!</td></tr>'
    // button
    . '<tr><td class="px" style="padding:36px 40px 0 40px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
    . '<td style="background:#daa520;"><a href="' . $site . 'journey.html" style="display:inline-block;padding:15px 24px;' . $sans . ';font-size:12px;letter-spacing:2.5px;text-transform:uppercase;color:#080f24;text-decoration:none;font-weight:600;">Watch the journey &rarr;</a></td>'
    . '</tr></table></td></tr>'
    // footer
    . '<tr><td class="px" style="padding:56px 40px 0 40px;"><div style="height:1px;line-height:1px;font-size:0;background:#1c2747;">&nbsp;</div></td></tr>'
    . '<tr><td class="px" style="padding:22px 40px 34px 40px;' . $sans . ';font-size:12px;line-height:19px;color:#7d8aa5;">'
    . 'You are receiving this because this address was used on the contact form at <a href="' . $site . '" style="color:#a9b4cc;text-decoration:underline;">goodstewardcompute.com</a>. If that wasn’t you, you can ignore this email.<br><br>'
    . '&copy; ' . date('Y') . ' Good Steward Compute</td></tr>'
    . '</table></td></tr></table></body></html>';
}
function gsc_confirm_text(array $C, string $first): string {
  return implode("\r\n", [
    ($first !== '' ? $first . ', thank you' : 'Thank you') . ' for your submission. Our team is reviewing your message now and will be in touch soon.', '',
    'Have a great day!', '',
    'Watch the journey: ' . rtrim($C['main_url'], '/') . '/journey.html', '',
    '—', 'Good Steward Compute',
    'You are receiving this because this address was used on the contact form at goodstewardcompute.com. If that wasn’t you, you can ignore this email.',
  ]);
}
function gsc_send_confirmation(array $C, array $v): bool {
  if (empty($C['confirm']) || !gsc_confirm_ok($v['email'])) return false;
  $first = gsc_first_name($v['name']);
  $b = 'gsc-' . bin2hex(random_bytes(8));
  $body = "This is a multi-part message in MIME format.\r\n\r\n"
    . "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode(gsc_confirm_text($C, $first))) . "\r\n"
    . "--$b\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode(gsc_confirm_html($C, $first))) . "\r\n"
    . "--$b--\r\n";
  $headers = [
    'From' => '=?UTF-8?B?' . base64_encode($C['from_name']) . '?= <' . $C['from'] . '>',
    'MIME-Version' => '1.0', 'Content-Type' => 'multipart/alternative; boundary="' . $b . '"',
    'Auto-Submitted' => 'auto-replied', 'X-Auto-Response-Suppress' => 'All', 'X-Mailer' => 'GSC-Contact',
  ];
  if (!empty($C['confirm_reply_to'])) $headers['Reply-To'] = $C['confirm_reply_to'];
  $subject = '=?UTF-8?B?' . base64_encode($C['confirm_subject']) . '?=';
  return gsc_mail($C, $v['email'], $subject, $body, $headers);
}


/* ---------------- delivery ----------------
   With 'smtp' filled in (Google Workspace), mail goes out through Google, so it is signed by your domain and lands in
   inboxes. Without it, PHP mail() on the host is used. */
function gsc_mail(array $C, string $to, string $subject, string $body, array $headers): bool {
  $smtp = $C['smtp'] ?? [];
  if (empty($smtp['user'])) return @mail($to, $subject, $body, $headers, '-f' . $C['from']);
  $domain = substr(strrchr($C['from'], '@') ?: '@localhost', 1);
  $head = ['Date' => date('r'), 'Message-ID' => '<' . bin2hex(random_bytes(12)) . '@' . $domain . '>', 'To' => '<' . $to . '>', 'Subject' => $subject] + $headers;
  $msg = '';
  foreach ($head as $k => $v) $msg .= $k . ': ' . $v . "\r\n";
  $msg .= "\r\n" . preg_replace("/\r?\n/", "\r\n", $body);
  try { return gsc_smtp($smtp, $C['from'], $to, $msg); }
  catch (Throwable $e) { error_log('GSC contact SMTP: ' . $e->getMessage()); return false; }
}
/** Minimal SMTP client: STARTTLS (587) or implicit TLS (465), AUTH LOGIN. */
function gsc_smtp(array $s, string $from, string $to, string $msg): bool {
  $secure = $s['secure'] ?? 'tls'; $host = $s['host'] ?? 'smtp.gmail.com'; $port = (int)($s['port'] ?? 587);
  $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'peer_name' => $host]]);
  $fp = @stream_socket_client(($secure === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
  if (!$fp) throw new RuntimeException("connect $host:$port failed: $errstr");
  stream_set_timeout($fp, 20);
  $read = function () use ($fp): array { $all = ''; while (($line = fgets($fp, 1024)) !== false) { $all .= $line; if (strlen($line) < 4 || $line[3] !== '-') break; } return [(int)substr($all, 0, 3), trim($all)]; };
  $cmd = function (string $c, array $want) use ($fp, $read): string { fwrite($fp, $c . "\r\n"); [$code, $txt] = $read(); if (!in_array($code, $want, true)) throw new RuntimeException('SMTP ' . explode(' ', $c)[0] . " → $txt"); return $txt; };
  [$code, $txt] = $read(); if ($code !== 220) throw new RuntimeException("greeting → $txt");
  $me = 'contact.' . (substr(strrchr($from, '@') ?: '@localhost', 1));
  $cmd("EHLO $me", [250]);
  if ($secure === 'tls') {
    $cmd('STARTTLS', [220]);
    if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) throw new RuntimeException('TLS handshake failed');
    $cmd("EHLO $me", [250]);
  }
  $cmd('AUTH LOGIN', [334]); $cmd(base64_encode($s['user']), [334]); $cmd(base64_encode(str_replace(' ', '', (string)$s['pass'])), [235]);
  $cmd('MAIL FROM:<' . $from . '>', [250]); $cmd('RCPT TO:<' . $to . '>', [250, 251]); $cmd('DATA', [354]);
  $cmd(preg_replace('/^\./m', '..', $msg) . "\r\n.", [250]);   // dot-stuffing, then end of data
  @fwrite($fp, "QUIT\r\n"); fclose($fp);
  return true;
}
