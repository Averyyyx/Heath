'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { preparePublic } = require('./prepare-public');

function createProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-prepare-public-'));
  return {
    root,
    source: path.join(root, 'src', 'renderer', 'dist'),
    target: path.join(root, 'public'),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true })
  };
}

test('copies the renderer build into public and replaces the previous output', () => {
  const project = createProject();
  try {
    fs.mkdirSync(path.join(project.source, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(project.source, 'index.html'), '<main>Hearth</main>');
    fs.writeFileSync(path.join(project.source, 'assets', 'app.js'), 'window.hearth = true;');
    fs.mkdirSync(project.target, { recursive: true });
    fs.writeFileSync(path.join(project.target, 'old-file.txt'), 'old build');

    const result = preparePublic({ root: project.root, log: () => {} });

    assert.equal(result, project.target);
    assert.equal(fs.readFileSync(path.join(project.target, 'index.html'), 'utf8'), '<main>Hearth</main>');
    assert.equal(fs.readFileSync(path.join(project.target, 'assets', 'app.js'), 'utf8'), 'window.hearth = true;');
    assert.equal(fs.existsSync(path.join(project.target, 'old-file.txt')), false);
  } finally {
    project.cleanup();
  }
});

test('missing renderer output does not delete the previous public build', () => {
  const project = createProject();
  try {
    fs.mkdirSync(project.target, { recursive: true });
    fs.writeFileSync(path.join(project.target, 'keep-me.txt'), 'last known good build');

    assert.throws(
      () => preparePublic({ root: project.root, log: () => {} }),
      /Missing build output/
    );
    assert.equal(fs.readFileSync(path.join(project.target, 'keep-me.txt'), 'utf8'), 'last known good build');
  } finally {
    project.cleanup();
  }
});

test('a non-directory renderer output is rejected without replacing public', () => {
  const project = createProject();
  try {
    fs.mkdirSync(path.dirname(project.source), { recursive: true });
    fs.writeFileSync(project.source, 'not a directory');
    fs.mkdirSync(project.target, { recursive: true });
    fs.writeFileSync(path.join(project.target, 'keep-me.txt'), 'last known good build');

    assert.throws(
      () => preparePublic({ root: project.root, log: () => {} }),
      /Missing build output/
    );
    assert.equal(fs.readFileSync(path.join(project.target, 'keep-me.txt'), 'utf8'), 'last known good build');
  } finally {
    project.cleanup();
  }
});
