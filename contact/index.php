<?php
// The form lives on the Gridline page; this subdomain only processes it.
define('GSC_CONTACT', true);
$C = require __DIR__ . '/config.php';
header('Location: ' . $C['main_url'] . '#contact', true, 302);
