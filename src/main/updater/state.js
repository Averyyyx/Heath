'use strict';

const VALID_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const VALID_PHASES = new Set(['launching', 'failed']);
const VALID_FAILURE_CODES = new Set([
  'quiet-launch-failed',
  'visible-launch-failed',
  'install-interrupted'
]);

function createUpdateState({ app, fs, path, compareVersions, now = () => new Date().toISOString() }) {
  function statePath() {
    return path.join(app.getPath('userData'), 'update-state.json');
  }

  function read() {
    try {
      const value = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
      if (
        value?.schemaVersion !== 1 ||
        !VALID_PHASES.has(value.phase) ||
        typeof value.version !== 'string' ||
        !VALID_VERSION.test(value.version) ||
        typeof value.installerName !== 'string' ||
        !/^Hearth-[0-9A-Za-z.+-]+-Setup\\.exe$/i.test(value.installerName) ||
        typeof value.startedAt !== 'string' ||
        !Number.isFinite(Date.parse(value.startedAt)) ||
        typeof value.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(value.updatedAt)) ||
        (value.failureCode !== null && !VALID_FAILURE_CODES.has(value.failureCode))
      ) {
        return { status: 'corrupt' };
      }
      return { status: 'ok', value };
    } catch (error) {
      if (error.code === 'ENOENT') return { status: 'empty' };
      return { status: 'corrupt' };
    }
  }

  function write(value) {
    const destination = statePath();
    const directory = path.dirname(destination);
    fs.mkdirSync(directory, { recursive: true });
    const temporary = `${destination}.${process.pid || 'app'}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      fs.renameSync(temporary, destination);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch {}
      throw error;
    }
  }

  function markLaunching({ version, installerPath }) {
    if (typeof version !== 'string' || !VALID_VERSION.test(version)) {
      throw new Error('Некорректная версия для журнала обновления.');
    }
    const installerName = path.basename(String(installerPath || ''));
    if (!/^Hearth-[0-9A-Za-z.+-]+-Setup\.exe$/i.test(installerName)) {
      throw new Error('Некорректное имя установщика для журнала обновления.');
    }
    const previous = read();
    const timestamp = now();
    write({
      schemaVersion: 1,
      phase: 'launching',
      version,
      installerName,
      startedAt: previous.status === 'ok' && previous.value.version === version
        ? previous.value.startedAt
        : timestamp,
      updatedAt: timestamp,
      failureCode: null
    });
  }

  function markFailed(failureCode) {
    if (!VALID_FAILURE_CODES.has(failureCode)) {
      throw new Error('Некорректный код ошибки обновления.');
    }
    const previous = read();
    if (previous.status !== 'ok') return false;
    write({ ...previous.value, phase: 'failed', updatedAt: now(), failureCode });
    return true;
  }

  function clear() {
    try {
      fs.unlinkSync(statePath());
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }

  function reconcile(installedVersion) {
    const stored = read();
    if (stored.status !== 'ok') return stored;
    const record = stored.value;
    if (compareVersions(installedVersion, record.version) >= 0) {
      clear();
      return { status: 'installed', version: record.version };
    }
    if (record.phase === 'launching') {
      markFailed('install-interrupted');
    }
    return {
      status: 'interrupted',
      version: record.version,
      failureCode: record.phase === 'launching' ? 'install-interrupted' : record.failureCode
    };
  }

  return { read, markLaunching, markFailed, clear, reconcile };
}

module.exports = { createUpdateState };
