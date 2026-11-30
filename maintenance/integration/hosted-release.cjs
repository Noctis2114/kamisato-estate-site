'use strict';
// One bounded compatibility release. Original assets stay immutable for open tabs.
const fs = require('node:fs'), path = require('node:path');
const fix = require('./hosted-fixes.cjs');
const refs = /(["'`])\.\/([^"'`\s]+\.(?:js|css))\1/g;
function dependencies(code) { return [...new Set([...code.matchAll(refs)].map(match => match[2]))]; }
function rewrite(code, mapping) { return code.replace(refs, (all, quote, name) => mapping[name] ? quote + './' + mapping[name] + quote : all); }
function jsonArray(source, name, suffix = '') {
  const prefix = 'const ' + name + ' = ' + (suffix ? 'new Set(' : '');
  const start = source.indexOf(prefix);
  if (start < 0 || source.indexOf(prefix, start + 1) >= 0) throw Error('SW anchor: ' + name);
  const at = start + prefix.length, close = source.indexOf(']' + (suffix || '\n'), at), end = close + 1;
  if (close < at) throw Error('SW array end: ' + name);
  return { start: at, end, value: JSON.parse(source.slice(at, end)) };
}
function policy(source) {
  for (const [name, suffix] of [['SHELL', ''], ['PRECACHE', ''], ['CRITICAL', ')']]) {
    const span = jsonArray(source, name, suffix); source = source.slice(0, span.start) + '[]' + source.slice(span.end);
  }
  return fix.sha(source.replace(/const CACHE = "[^"]+"/, 'const CACHE = "<release>"'));
}
function build(root) {
  const dir = path.join(root, 'maintenance/integration');
  const seed = JSON.parse(fs.readFileSync(path.join(dir, 'hosted-baseline.json'), 'utf8'));
  const original = new Map();
  for (const [name, hash] of Object.entries(seed.textHashes)) {
    const code = fs.readFileSync(path.join(root, 'assets', name), 'utf8');
    if (fix.sha(code) !== hash) throw Error('Original asset changed: ' + name);
    original.set(name, code);
  }
  const patched = fix.patchModules(original), canonical = new Map([...original, ...patched.modules]);
  const changed = new Set(patched.modules.keys());
  let added;
  do {
    added = false;
    for (const [name, code] of canonical) if (!changed.has(name) && dependencies(code).some(dep => changed.has(dep))) { changed.add(name); added = true; }
  } while (added);
  const releaseId = fix.sha(JSON.stringify([...canonical].map(([name, code]) => [name, fix.sha(code)]).sort())).slice(0, 12);
  const mapping = Object.fromEntries([...changed].sort().map(name => [name, name === fix.relationName ? name : name.replace(/\.js$/, '-estate-' + releaseId + '-' + fix.sha(canonical.get(name)).slice(0, 8) + '.js')]));
  const reverse = Object.fromEntries(Object.entries(mapping).map(([old, next]) => [next, old]));
  const files = [];
  for (const [name, target] of Object.entries(mapping)) {
    const before = canonical.get(name), output = rewrite(before, mapping), filename = path.join(root, 'assets', target);
    if (rewrite(output, reverse) !== before) throw Error('Reference rewrite is not reversible: ' + name);
    if (fs.existsSync(filename)) {
      if (fs.readFileSync(filename, 'utf8') !== output) throw Error('Immutable output drift: ' + target);
    } else fs.writeFileSync(filename, output, { flag: 'wx' });
    files.push({ source: name, output: target, originalSHA256: original.has(name) ? fix.sha(original.get(name)) : null,
      semanticFix: patched.modules.has(name), canonicalSHA256: fix.sha(before), outputSHA256: fix.sha(output), bytes: Buffer.byteLength(output) });
  }
  for (const [name, hash] of Object.entries(seed.entrypoints)) {
    const filename = path.join(root, name), before = fs.readFileSync(filename, 'utf8');
    let output = before;
    for (const [old, next] of Object.entries(mapping)) output = output.split('./assets/' + old).join('./assets/' + next);
    let restored = output;
    for (const [old, next] of Object.entries(mapping)) restored = restored.split('./assets/' + next).join('./assets/' + old);
    if (fix.sha(restored) !== hash) throw Error('Unrelated entrypoint drift: ' + name);
    fs.writeFileSync(filename, output);
  }
  const list = seed.assets.map(name => mapping[name] || name);
  if (!list.includes(fix.relationName)) list.push(fix.relationName);
  fs.writeFileSync(path.join(root, 'release-assets.json'), JSON.stringify(list) + '\n');
  const swfile = path.join(root, 'sw.js'); let sw = fs.readFileSync(swfile, 'utf8');
  if (policy(sw) !== seed.swPolicySHA256) throw Error('SW policy drift');
  const mapURL = url => url.startsWith('./assets/') && mapping[url.slice(9)] ? './assets/' + mapping[url.slice(9)] : url;
  const shell = jsonArray(sw, 'SHELL').value.map(mapURL);
  const entries = jsonArray(sw, 'PRECACHE').value.map(entry => ({ ...entry, url: mapURL(entry.url) }));
  const critical = jsonArray(sw, 'CRITICAL', ')').value.map(mapURL);
  const helperURL = './assets/' + fix.relationName;
  if (!shell.includes(helperURL)) shell.push(helperURL);
  if (!entries.some(entry => entry.url === helperURL)) entries.push({ url: helperURL, hash: fix.sha(fix.relationSource) });
  if (!critical.includes(helperURL)) critical.push(helperURL);
  let materializedPins = 0;
  for (const entry of entries) {
    if (entry.url.startsWith('./snapshot/')) { entry.hash = null; continue; }
    const filename = path.join(root, entry.url === './' ? 'index.html' : entry.url.slice(2));
    if (fs.existsSync(filename)) { entry.hash = fix.sha(fs.readFileSync(filename)); materializedPins++; }
    else if (entry.url.startsWith('./assets/') && mapping[entry.url.slice(9)]) throw Error('Missing new asset');
  }
  for (const [name, value, suffix] of [['SHELL', shell, ''], ['PRECACHE', entries, ''], ['CRITICAL', critical, ')']]) {
    const span = jsonArray(sw, name, suffix);
    const text = name === 'CRITICAL' ? '[' + value.map(url => JSON.stringify(url)).join(', ') + ']' : JSON.stringify(value, null, 2);
    sw = sw.slice(0, span.start) + text + sw.slice(span.end);
  }
  const pins = Object.fromEntries(entries.map(entry => [entry.url, entry.hash]));
  const pythonPins = '{' + Object.keys(pins).sort().map(url => JSON.stringify(url) + ': ' + JSON.stringify(pins[url])).join(', ') + '}';
  const cacheRevision = fix.sha(pythonPins).slice(0, 12);
  sw = sw.replace(/const CACHE = "([^"]+)"/, (_, old) => 'const CACHE = "' + old.replace(/[^-]+$/, cacheRevision) + '"');
  if (policy(sw) !== seed.swPolicySHA256) throw Error('SW policy changed');
  fs.writeFileSync(swfile, sw);
  const report = { baseHead: seed.baseHead, releaseId, entry: mapping['index-C9yL8V4g.js'], semanticModules: 6, helperModules: 1,
    copiedImporters: files.filter(file => !file.semanticFix).length, originalsUnchanged: true, cacheRevision, materializedPins,
    changes: patched.changes, mapping, files };
  fs.writeFileSync(path.join(dir, 'hosted-release.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
module.exports = { build, dependencies, rewrite, policy };
if (require.main === module) { try { const root = path.resolve(process.argv[2] || path.join(__dirname, '../..')); const r = build(root); console.log(JSON.stringify({ releaseId: r.releaseId, entry: r.entry, files: r.files.length, copiedImporters: r.copiedImporters, materializedPins: r.materializedPins, cacheRevision: r.cacheRevision })); } catch (error) { console.error(error.stack); process.exitCode = 1; } }
