// Konsistens før publisering: samme versjon overalt, og filene appen trenger finnes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { VERSION } from '../js/version.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const rx = (v) => v.replace(/\./g, '\\.');

test('versjonen er lik i version.js, package.json, CHANGELOG og versjonslista i info-vinduet', () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('package.json')).version, VERSION);
  assert.match(read('CHANGELOG.md'), new RegExp(`## \\[${rx(VERSION)}\\]`));
  const html = read('index.html');
  const forste = /class="ai-vlog">\s*<b>v([\d.]+)<\/b>/.exec(html);
  assert.equal(forste?.[1], VERSION, 'øverste linje i versjonslista');
});

test('alle lokale skript, stilark og import har ?v=versjon, så nettleseren ikke bruker gammel kode', () => {
  const html = read('index.html');
  const lenker = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(lenker.length >= 2);
  for (const l of lenker) assert.ok(l.endsWith(`?v=${VERSION}`), l);
  for (const f of ['app.js', 'github.js', 'data.js', 'version.js']) {
    for (const m of read(`js/${f}`).matchAll(/from '(\.\/[^']+)'/g)) assert.ok(m[1].endsWith(`?v=${VERSION}`), `${f}: ${m[1]}`);
  }
});

test('navn, versjon og (i)-knapp øverst til venstre', () => {
  const html = read('index.html');
  assert.match(html, /class="ai-row"[\s\S]*Fiskelykke<span class="ai-ver" id="versionTop">[\s\S]*id="aiBtn"/);
});

test('datafilene for notater og iNatur finnes og er gyldig JSON', () => {
  assert.ok(Array.isArray(JSON.parse(read('data/notater.json')).notater));
  assert.equal(typeof JSON.parse(read('data/inatur.json')).lenker, 'object');
});

test('manifest og ikon finnes', () => {
  const man = JSON.parse(read('manifest.webmanifest'));
  for (const i of man.icons) assert.ok(existsSync(new URL(i.src, root)), `mangler ${i.src}`);
  assert.match(read('icons/icon.svg'), /id="fisk"/);
});

test('lokale skript og stilark i index.html finnes', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/(?:src|href)="((?:js|css|icons)\/[^"?]+)/g)) assert.ok(existsSync(new URL(m[1], root)), m[1]);
});
