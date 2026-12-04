'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const allowlistPath = path.join(__dirname, 'structure-allowlist.json');

const SKIPPED_EXTENSIONS = new Set(['.svg', '.json', '.md', '.png', '.ico', '.icns', '.woff', '.woff2', '.lock', '.yml', '.yaml', '.html']);

function limitFor(file) {
  const normalized = file.split(path.sep).join('/');
  const ext = path.extname(normalized);
  const base = path.basename(normalized);
  if (SKIPPED_EXTENSIONS.has(ext) || base.endsWith('-lock.json')) return null;
  if (/(^|\/)(tests?|__tests__)\//.test(normalized) || /\.test\.(js|ts|tsx)$/.test(normalized)) return null;
  if (/(^|\/)(artifacts|dist|public|node_modules)\//.test(normalized)) return null;
  if (normalized === 'src/server/index.js') return 600;
  if (ext === '.css') return 600;
  if (normalized.startsWith('src/main/') || normalized.startsWith('src/preload/')) return 350;
  if (normalized.startsWith('src/server/')) return 400;
  if (normalized.startsWith('src/renderer/src/')) {
    if (/\/use[A-Z][A-Za-z0-9]*\.(ts|tsx)$/.test(normalized)) return 250;
    if (ext === '.tsx' || ext === '.ts') return 400;
  }
  return null;
}

function countLines(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  if (text.length === 0) return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

function check({ files, allowlist, lineCount = countLines }) {
  const problems = [];
  for (const file of files) {
    const limit = limitFor(file);
    if (limit === null) continue;
    const lines = lineCount(file);
    const allowed = allowlist[file];
    if (allowed === undefined) {
      if (lines > limit) problems.push(`${file}: ${lines} lines, limit ${limit}. Split it by purpose (docs/engineering-rules.md, section 3).`);
    } else if (lines <= limit) {
      problems.push(`${file}: ${lines} lines now fits the limit ${limit}. Remove it from scripts/structure-allowlist.json.`);
    } else if (lines > allowed) {
      problems.push(`${file}: grew to ${lines} lines, the allowlist permits ${allowed}. Do not add code to an oversized file.`);
    }
  }
  for (const file of Object.keys(allowlist)) {
    if (!files.includes(file)) problems.push(`${file}: listed in the allowlist but no longer exists. Remove it from scripts/structure-allowlist.json.`);
  }
  return problems;
}

function main() {
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
  if (process.argv.includes('--print-allowlist')) {
    const result = {};
    for (const file of files) {
      const limit = limitFor(file);
      if (limit === null) continue;
      const lines = countLines(file);
      if (lines > limit) result[file] = lines;
    }
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    return;
  }
  const problems = check({ files, allowlist });
  if (problems.length) {
    console.error('Structure check failed:\n' + problems.map((p) => '  - ' + p).join('\n'));
    process.exit(1);
  }
  console.log('Structure check passed.');
}

if (require.main === module) main();

module.exports = { check, limitFor };
