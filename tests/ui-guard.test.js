'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findUiViolations } = require('../scripts/check-ui-guards');

test('UI guard catches native select, alert, confirm and title attributes', () => {
  const violations = findUiViolations([{
    path: 'src/renderer/src/Bad.tsx',
    content: '<select /><button title="help" /><script>window.alert("x"); confirm("y");</script>'
  }]);
  assert.equal(violations.length, 3);
});

test('UI guard permits the single hidden select used by the themed Select component', () => {
  const violations = findUiViolations([{
    path: 'src/renderer/src/components/ui/index.tsx',
    content: '<select aria-hidden="true" />'
  }]);
  assert.deepEqual(violations, []);
});

test('UI guard ignores component title props that are not native HTML tooltips', () => {
  const violations = findUiViolations([{
    path: 'src/renderer/src/ModalHost.tsx',
    content: '<Modal title="Manage workspace" />'
  }]);
  assert.deepEqual(violations, []);
});

test('UI guard does not mistake local title variables or custom dialogs for browser APIs', () => {
  const violations = findUiViolations([{
    path: 'src/renderer/src/Good.tsx',
    content: "const title = 'Profile'; showAlert('message'); askConfirm('question');"
  }]);
  assert.deepEqual(violations, []);
});
