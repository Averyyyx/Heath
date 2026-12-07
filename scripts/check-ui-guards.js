'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SELECT_WRAPPER = 'src/renderer/src/components/ui/index.tsx';

function findUiViolations(sources) {
  const violations = [];
  for (const source of sources) {
    const file = source.path.split(path.sep).join('/');
    const content = source.content;
    if (file !== SELECT_WRAPPER && /<select\b/i.test(content)) {
      violations.push(file + ': native select markup is not allowed outside the themed Select component.');
    }
    if (/\b(?:window\.)?(?:alert|confirm)\s*\(/.test(content)) {
      violations.push(file + ': native alert()/confirm() calls are not allowed.');
    }
    if (/<[A-Za-z][\w.:-]*(?:(?!>).)*\btitle\s*=/s.test(content)) {
      violations.push(file + ': native title attributes are not allowed; use the Hearth tooltip system.');
    }
  }
  return violations;
}

function main() {
  const files = execFileSync('git', ['ls-files', 'src/renderer/src'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((file) => /\.(tsx?|jsx?)$/.test(file));
  const sources = files.map((file) => ({ path: file, content: fs.readFileSync(path.join(ROOT, file), 'utf8') }));
  const violations = findUiViolations(sources);
  if (violations.length) {
    process.stderr.write('UI guard failed:\n' + violations.map((item) => '  - ' + item).join('\n') + '\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write('UI guard passed: no native select, alert/confirm, or title attributes.\n');
}

if (require.main === module) main();
module.exports = { findUiViolations };
