#!/usr/bin/env node
// Encrypts every page from src/ into the published site.
//
// Usage: node scripts/build.mjs
//
// Reads src/config.json for passwords (src/ is git-ignored, never commit it).
// - src/prototypes.html        -> embedded in index.html (index password)
// - src/<project dir>/*.html   -> <project dir>/*.html as a sign-in page (project password)
//
// Pages are encrypted with AES-256-GCM using a PBKDF2-SHA256 key. Each project
// shares one salt, so one sign-in unlocks all of its pages for the browser tab.

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { webcrypto as crypto, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const ITERATIONS = 600000;
const PAYLOAD_START = '<script type="application/json" id="payload">';
const PAYLOAD_END = '</script>';

const b64 = bytes => Buffer.from(bytes).toString('base64');

async function makeKey(password, salt) {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
}

async function encrypt(key, salt, plaintext, extra = {}) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  return JSON.stringify({ v: 1, ...extra, iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) });
}

// Stamp local css/js/asset links with a hash of the file's contents, so a browser
// never pairs a new page with a cached old script or stylesheet (or the reverse).
// Any existing ?v=... on the link is replaced.
const fingerprint = async (html, projectDir) => {
  const refs = [...html.matchAll(/(href|src)="((?:css|js|assets)\/[^"?#]+)(?:\?v=[^"]*)?"/g)];
  let out = html;
  for (const [match, attr, file] of refs) {
    let hash;
    try {
      hash = createHash('sha1').update(await readFile(path.join(ROOT, projectDir, file))).digest('hex').slice(0, 10);
    } catch {
      continue; // not a local file in this project; leave the link alone
    }
    out = out.replace(match, `${attr}="${file}?v=${hash}"`);
  }
  return out;
};

// GitHub Pages lets browsers keep a page for 10 minutes, but always serves the
// newest script whatever ?v= says. So for a while after a deploy, a cached old
// page can load a newer script that expects markup the page doesn't have, and
// the script stops halfway, leaving the page half drawn. This goes first in
// every page: if one of the site's own scripts throws while the page starts,
// it loads a fresh copy of the page once (?fresh= skips both caches), then
// tidies the address. It never reloads twice in a row, so a real bug can't loop.
const RECOVER = `<script>
(function () {
  var KEY = "fresh-reload", started = Date.now();
  try {
    var here = new URL(location.href);
    if (here.searchParams.has("fresh")) { here.searchParams.delete("fresh"); history.replaceState(history.state, "", here); }
  } catch (e) {}
  setTimeout(function () { try { sessionStorage.removeItem(KEY); } catch (e) {} }, 15000);
  addEventListener("error", function (e) {
    if (Date.now() - started > 8000 || !e.filename || e.filename.indexOf(location.origin) !== 0) return;
    try { if (sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, "1"); } catch (err) { return; }
    var url = new URL(location.href);
    url.searchParams.set("fresh", Date.now());
    location.replace(url);
  });
})();
</script>`;
const withRecover = html => html.replace(/<head[^>]*>/i, m => `${m}\n${RECOVER}`);

const CONFIG_PATH = path.join(SRC, 'config.json');
const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));

// Keep one salt per project across builds (saved in the git-ignored config).
// The key then stays the same between deploys, so a tab that has unlocked a
// project isn't asked again after a rebuild or by a page the CDN cached.
let configChanged = false;
const stableSalt = entry => {
  if (!entry.salt) {
    entry.salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    configChanged = true;
  }
  return Uint8Array.from(Buffer.from(entry.salt, 'base64'));
};
const lockPage = await readFile(path.join(ROOT, 'scripts/lock-page.html'), 'utf8');

// Root index
{
  const salt = stableSalt(config.index);
  const key = await makeKey(config.index.password, salt);
  const payload = await encrypt(key, salt, await readFile(path.join(SRC, 'prototypes.html'), 'utf8'));
  const target = path.join(ROOT, 'index.html');
  const html = await readFile(target, 'utf8');
  const from = html.indexOf(PAYLOAD_START);
  const to = html.indexOf(PAYLOAD_END, from);
  if (from === -1 || to === -1) throw new Error(`Could not find ${PAYLOAD_START} in index.html`);
  await writeFile(target, html.slice(0, from + PAYLOAD_START.length) + payload + html.slice(to));
  console.log('index.html');
}

// Prototypes
for (const project of config.projects) {
  const salt = stableSalt(project);
  const key = await makeKey(project.password, salt);
  const pages = (await readdir(path.join(SRC, project.dir))).filter(f => f.endsWith('.html'));
  // Show the project's favicon on the sign-in screen too, when it has one
  const iconTag = await fingerprint('<link rel="icon" type="image/png" href="assets/favicon.png">', project.dir);
  const icon = iconTag.includes('?v=') ? iconTag : '';
  for (const page of pages) {
    const source = withRecover(await fingerprint(await readFile(path.join(SRC, project.dir, page), 'utf8'), project.dir));
    const payload = await encrypt(key, salt, source, { project: project.dir });
    const html = lockPage.replaceAll('{{NAME}}', project.name)
      .replace('{{ICON}}', icon)
      .replace('{{PAYLOAD}}', () => payload);
    await writeFile(path.join(ROOT, project.dir, page), html);
    console.log(path.join(project.dir, page));
  }
}

if (configChanged) {
  await writeFile(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n');
  console.log('src/config.json (saved project salts)');
}
