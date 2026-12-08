'use strict';

const { createServerReadiness } = require('./lib/server-readiness');

function createServerProcessService({
  app,
  path,
  fs,
  fork,
  http,
  process,
  paths,
  serverPort,
  serverUrl,
  getOrCreateSecrets,
  isDevAccountEnabled,
  maxRestarts = 5,
  schedule = setTimeout,
  cancelSchedule = clearTimeout,
  stopGracePeriodMs = 5000,
  forceStopWaitMs = 1500
}) {
  let serverProcess = null;
  let serverReady = false;
  let serverRestarts = 0;
  let restartTimer = null;
  let stopped = false;
  let stoppingPromise = null;

  const { waitForServer } = createServerReadiness({
    http,
    serverUrl,
    getServerProcess: () => serverProcess
  });

  function getServerRuntime() {
    return { execPath: process.execPath, useElectronAsNode: true };
  }

  function startServer() {
    if (stopped || app.isQuitting || serverProcess) return;
    const userDataDir = path.join(app.getPath('userData'), 'data');
    const directories = [
      [userDataDir, 'Created userData directory:'],
      [path.join(userDataDir, 'uploads'), 'Created uploads directory:'],
      [path.join(userDataDir, 'tmp'), 'Created tmp directory:']
    ];
    for (const [directory, label] of directories) {
      if (!fs.existsSync(directory)) {
        fs.mkdirSync(directory, { recursive: true });
        console.log(label, directory);
      }
    }

    const serverPath = paths.serverPath;
    const serverCwd = paths.serverWorkingDirectory;
    const runtime = getServerRuntime();
    console.log('Starting server with:');
    console.log('  serverPath:', serverPath);
    console.log('  serverCwd:', serverCwd);
    console.log('  runtime:', runtime.execPath);
    console.log('  userDataDir:', userDataDir);
    console.log('  PORT:', serverPort);

    if (!fs.existsSync(serverPath)) {
      const error = `Server file not found: ${serverPath}`;
      console.error(error);
      throw new Error(error);
    }

    const secrets = getOrCreateSecrets();
    const inheritedEnv = { ...process.env };
    if (app.isPackaged) {
      for (const key of Object.keys(inheritedEnv)) {
        if (key.startsWith('HEARTH_DEV_') || key === 'HEARTH_DEVELOPER_EMAIL' || key === 'HEARTH_PREMIUM_SANDBOX') delete inheritedEnv[key];
      }
    }
    const developerEnv = isDevAccountEnabled() ? {
      HEARTH_DEV_PASSWORD: secrets.DEVELOPER_PASSWORD,
      HEARTH_DEVELOPER_EMAIL: secrets.DEVELOPER_EMAIL || process.env.HEARTH_DEVELOPER_EMAIL || 'dev@hearth.private'
    } : {};
    const child = fork(serverPath, [], {
      cwd: serverCwd,
      execPath: runtime.execPath,
      env: {
        ...inheritedEnv,
        ...(runtime.useElectronAsNode ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        ELECTRON_DESKTOP: '1',
        USE_MEMORY_SESSION: 'true',
        PORT: String(serverPort),
        HOST: '127.0.0.1',
        NODE_ENV: 'production',
        CLIENT_ORIGIN: serverUrl,
        SESSION_SECRET: process.env.SESSION_SECRET || secrets.SESSION_SECRET,
        JWT_SECRET: process.env.JWT_SECRET || secrets.JWT_SECRET,
        DATA_DIR: userDataDir,
        DB_PATH: path.join(userDataDir, 'hearth.db'),
        HEARTH_DEV_ACCOUNT: isDevAccountEnabled() ? 'true' : 'false',
        ...developerEnv
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    });
    serverProcess = child;

    let childSpawned = false;
    child.once('spawn', () => { childSpawned = true; });
    child.on('error', (error) => {
      console.error('Server process error:', error);
      if (!childSpawned && serverProcess === child) serverProcess = null;
    });
    child.on('exit', (code, signal) => {
      console.log(`Server process exited with code ${code} and signal ${signal}`);
      if (serverProcess === child) serverProcess = null;

      const crashed = code !== 0 && signal !== 'SIGTERM' && signal !== 'SIGKILL';
      if (!crashed || !serverReady || stopped || app.isQuitting) return;

      console.error('Server crashed! Exit code:', code);
      if (serverRestarts >= maxRestarts) {
        console.error('Server restart limit reached; giving up.');
        return;
      }

      serverRestarts += 1;
      const delay = 1000 * serverRestarts;
      console.log(`Restarting server in ${delay} ms (attempt ${serverRestarts}/${maxRestarts})`);
      restartTimer = schedule(() => {
        restartTimer = null;
        if (stopped || app.isQuitting || serverProcess) return;
        try {
          startServer();
        } catch (error) {
          console.error('Failed to restart server:', error);
        }
      }, delay);
      restartTimer?.unref?.();
    });

    child.stdout?.on('data', (data) => console.log('[Server stdout]', data.toString()));
    child.stderr?.on('data', (data) => console.error('[Server stderr]', data.toString()));
    console.log('Server process started with PID:', child.pid);
  }

  function waitForExit(child, timeoutMs) {
    if (serverProcess !== child || child.exitCode !== null || child.signalCode !== null) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (exited) => {
        if (settled) return;
        settled = true;
        cancelSchedule(timer);
        child.removeListener('exit', onExit);
        resolve(exited);
      };
      const onExit = () => finish(true);
      const timer = schedule(() => finish(false), timeoutMs);
      child.once('exit', onExit);
    });
  }

  function stop({ gracePeriodMs = stopGracePeriodMs, forceWaitMs = forceStopWaitMs } = {}) {
    stopped = true;
    if (restartTimer !== null) {
      cancelSchedule(restartTimer);
      restartTimer = null;
    }
    if (stoppingPromise) return stoppingPromise;

    const child = serverProcess;
    if (!child) {
      stoppingPromise = Promise.resolve({ stopped: true, forced: false });
      return stoppingPromise;
    }

    stoppingPromise = (async () => {
      let exited = false;
      try {
        const gracefulExit = waitForExit(child, gracePeriodMs);
        child.kill('SIGTERM');
        exited = await gracefulExit;
      } catch (error) {
        console.warn('Could not gracefully stop embedded server:', error.message);
      }

      let forced = false;
      if (!exited) {
        forced = true;
        try {
          const forcedExit = waitForExit(child, forceWaitMs);
          child.kill('SIGKILL');
          exited = await forcedExit;
        } catch (error) {
          console.error('Could not force-stop embedded server:', error.message);
        }
      }

      if (!exited) {
        console.error('Embedded server did not exit before the shutdown deadline.');
        // Allow a later user-initiated quit to retry termination. The service
        // remains stopped (no restarts), but a failed attempt must not be cached.
        stoppingPromise = null;
      }
      return { stopped: exited, forced };
    })();

    return stoppingPromise;
  }

  return {
    startServer,
    waitForServer,
    markReady() { serverReady = true; },
    stop,
    getProcess() { return serverProcess; }
  };
}

module.exports = { createServerProcessService };
