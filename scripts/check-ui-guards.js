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
    if (/<[a-z][\w-]*(?:(?!>).)*\btitle\s*=/s.test(content)) {
      violations.push(file + ': native title attributes are not allowed; use the Hearth tooltip system.');
    }
  }
  return violations;
}

function findMainWindowViolations(sources) {
  const violations = [];
  for (const source of sources) {
    const file = source.path.split(path.sep).join('/');
    if (/\b(?:dialog\.)?showMessageBox(?:Sync)?\s*\(|\bshowErrorBox\s*\(/.test(source.content)) {
      violations.push(file + ': native Electron message boxes are not allowed; use the Hearth dialog window.');
    }
    if (/\bMenu\.buildFromTemplate\s*\(|\bnew\s+Menu\s*\(/.test(source.content)) {
      violations.push(file + ': native Electron menus are not allowed; use the Hearth tray/menu window.');
    }
  }
  return violations;
}

function findMainWindowViolations(sources) {
  const violations = [];
  for (const source of sources) {
    const file = source.path.split(path.sep).join('/');
    if (/\b(?:dialog\.)?showMessageBox(?:Sync)?\s*\(|\bshowErrorBox\s*\(/.test(source.content)) {
      violations.push(file + ': native Electron message boxes are not allowed; use the Hearth dialog window.');
    }
    if (/\bMenu\.buildFromTemplate\s*\(|\bnew\s+Menu\s*\(/.test(source.content)) {
      violations.push(file + ': native Electron menus are not allowed; use the Hearth tray/menu window.');
    }
  }
  return violations;
}

function main() {
  const rendererFiles = execFileSync('git', ['ls-files', 'src/renderer/src'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((file) => /\.(tsx?|jsx?)$/.test(file));
  const mainFiles = execFileSync('git', ['ls-files', 'src/main'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((file) => /\.(tsx?|jsx?)$/.test(file));
  const rendererSources = rendererFiles.map((file) => ({ path: file, content: fs.readFileSync(path.join(ROOT, file), 'utf8') }));
  const mainSources = mainFiles.map((file) => ({ path: file, content: fs.readFileSync(path.join(ROOT, file), 'utf8') }));
  const violations = [...findUiViolations(rendererSources), ...findMainWindowViolations(mainSources)];
  if (violations.length) {
    process.stderr.write('UI guard failed:\n' + violations.map((item) => '  - ' + item).join('\n') + '\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write('UI guard passed: themed renderer controls and custom Electron dialogs/menus only.\n');
}

if (require.main === module) main();
module.exports = { findUiViolations, findMainWindowViolations };
