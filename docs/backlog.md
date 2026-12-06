# Engineering backlog

This file separates repository work from validation that requires a real target machine.

## Repository work

- [x] Review and finish Electron lifecycle boundaries after extracting startup orchestration into `src/main/startup.js` and startup failure UI into `src/main/windows/error-window.js`: secondary instances exit before profile migration, shutdown interrupts startup safely, startup failures stop the embedded server, and activation is registered only after successful startup.
- [x] Add static packaging guards for the Windows executable name, stable upgrade identity, unpacked runtime paths, and the native SQLite post-pack hook.
- [x] Add a visual-diff comparison tool and preserve the captured 0.0.8 screenshot baseline.

No additional repository-only implementation task is currently recorded as blocking this branch.

## External validation — not executable in the current environment

These checks remain open and must not be reported as passed:

- [ ] Build and install the packaged Windows application; verify the executable name and that native SQLite modules load from the packaged app.
- [ ] Upgrade an installed previous build in place and verify that the existing app identity and user profile are preserved.
- [ ] Capture the current application screenshots on the target environment, run `npm run visual-diff` against the 0.0.8 baseline, and review every changed region.

These are runtime acceptance checks, not missing code changes. They require a Windows machine with the project dependencies installed and a runnable application build.
