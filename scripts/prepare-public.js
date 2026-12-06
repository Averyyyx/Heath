'use strict';

const fs = require('node:fs');
const path = require('node:path');

function copyRecursive(from, to, fsApi = fs, pathApi = path) {
  if (!fsApi.existsSync(from)) {
    throw new Error(`Missing build output: ${from}. Run "npm run build:client" first.`);
  }

  fsApi.mkdirSync(to, { recursive: true });

  for (const entry of fsApi.readdirSync(from, { withFileTypes: true })) {
    const srcPath = pathApi.join(from, entry.name);
    const destPath = pathApi.join(to, entry.name);

    if (entry.isDirectory()) {
      copyRecursive(srcPath, destPath, fsApi, pathApi);
    } else {
      fsApi.copyFileSync(srcPath, destPath);
    }
  }
}

function preparePublic({ root = path.join(__dirname, '..'), fsApi = fs, pathApi = path, log = console.log } = {}) {
  const source = pathApi.join(root, 'src', 'renderer', 'dist');
  const target = pathApi.join(root, 'public');
  if (!fsApi.existsSync(source) || !fsApi.statSync(source).isDirectory()) {
    throw new Error(`Missing build output: ${source}. Run "npm run build:client" first.`);
  }

  const staging = fsApi.mkdtempSync(pathApi.join(root, '.public-staging-'));
  try {
    copyRecursive(source, staging, fsApi, pathApi);
    if (fsApi.existsSync(target)) fsApi.rmSync(target, { recursive: true, force: true });
    fsApi.renameSync(staging, target);
  } catch (error) {
    fsApi.rmSync(staging, { recursive: true, force: true });
    throw error;
  }

  log(`Copied client build to ${target}`);
  return target;
}

if (require.main === module) {
  try {
    preparePublic();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { preparePublic, copyRecursive };
