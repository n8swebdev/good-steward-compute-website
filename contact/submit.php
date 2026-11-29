<?php
/**
 * Good Steward Compute — contact handler for the form on the Gridline page.
 *   GET  ?token=1  → { token }          (anti-bot timing token, fetched when the visitor starts the form)
 *   POST           → { ok, first } | { ok:false, errors, form }   for the page's fetch() call
 *   POST (no JS)   → a minimal thank-you / error page that links back to the site
 */
declare(strict_types=1);
define('GSC_CONTACT', true);
require __DIR__ . '/lib.php';
$C = gsc_config();

// ---- CORS: only the site's own pages may use this endpoint
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = in_array($origin, $C['allowed_origins'], true);
if ($origin !== '' && $allowed) { header('Access-Control-Allow-Origin: ' . $origin); header('Vary: Origin'); }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { header('Access-Control-Allow-Methods: GET, POST'); header('Access-Control-Allow-Headers: Accept'); http_response_code(204); exit; }
$wantsJson = str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json');
$json = function (int $code, array $body) { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); echo json_encode($body, JSON_UNESCAPED_UNICODE); exit; };
$page = function (bool $ok, string $msg) use ($C) {
  header('Content-Type: text/html; charset=utf-8'); $h = fn($s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); $back = $h($C['main_url']) . '#contact';
  echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . ($ok ? 'Thank you' : 'Please try again') . ' — Good Steward Compute</title><meta name="robots" content="noindex">'
    . '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#080f24;color:#f5f0e8;font:17px/1.6 system-ui,sans-serif">'
    . '<main style="max-width:520px;padding:32px"><p style="color:#daa520;letter-spacing:.2em;font-size:12px;text-transform:uppercase">Good Steward Compute · Gridline</p>'
    . '<h1 style="font-size:40px;line-height:1.1;margin:12px 0 18px">' . ($ok ? 'Thank you. We’ll be in touch.' : 'Something needs another look.') . '</h1><p style="opacity:.75">' . $h($msg) . '</p>'
    . '<p><a href="' . $back . '" style="display:inline-block;margin-top:18px;padding:14px 22px;background:#daa520;color:#080f24;text-decoration:none;letter-spacing:.14em;font-size:12px;text-transform:uppercase">Back to Gridline</a></p></main>';
  exit;
};

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  if (isset($_GET['token'])) { if ($origin !== '' && !$allowed) $json(403, ['ok' => false]); $json(200, ['token' => gsc_token()]); }
  header('Location: ' . $C['main_url'] . '#contact', true, 302); exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
if ($origin !== '' && !$allowed) $wantsJson ? $json(403, ['ok' => false, 'form' => 'This form can only be sent from goodstewardcompute.com.']) : $page(false, 'This form can only be sent from our website.');

// ---- quiet drop for bots: honeypot filled or a forged/too-fast token (they are told it worked)
$bot = ($_POST['website'] ?? '') !== '' || gsc_check_token((string)($_POST['token'] ?? '')) === 'bad';
[$v, $errors] = gsc_validate();
if ($errors) $wantsJson ? $json(422, ['ok' => false, 'errors' => $errors]) : $page(false, implode(' ', $errors) . ' Please go back and check the form.');
if ($bot) $wantsJson ? $json(200, ['ok' => true, 'first' => '']) : $page(true, 'Your note is on its way.');
if (!gsc_rate_ok($C)) $wantsJson ? $json(429, ['ok' => false, 'form' => 'Too many submissions from this connection. Please try again in an hour.']) : $page(false, 'Too many submissions from this connection. Please try again in an hour.');

if (!gsc_send($C, $v)) $wantsJson ? $json(502, ['ok' => false, 'form' => 'We couldn’t send your message just now. Please try again in a few minutes.']) : $page(false, 'We couldn’t send your message just now. Please try again in a few minutes.');
gsc_rate_ok($C, true);
gsc_send_confirmation($C, $v);   // branded thank-you to the visitor (best effort; never blocks the reply)
$first = explode(' ', $v['name'])[0];
$wantsJson ? $json(200, ['ok' => true, 'first' => $first]) : $page(true, 'Our team is reviewing your message now and will be in touch soon. Have a great day!');
