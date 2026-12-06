# Engineering backlog

This file tracks unfinished engineering work that must not be presented as completed functionality.

- [x] Review and finish Electron lifecycle boundaries after extracting startup orchestration into `src/main/startup.js` and startup failure UI into `src/main/windows/error-window.js`: secondary instances exit before profile migration, shutdown interrupts startup safely, startup failures stop the embedded server, and activation is registered only after successful startup.
- Complete packaged Windows smoke checks, including verification of the executable name, unpacked native SQLite modules, and in-place update compatibility.
- Run the visual-diff comparison against the captured 0.0.8 baseline and review every changed region.
