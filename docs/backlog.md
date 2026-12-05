# Engineering backlog

This file tracks unfinished engineering work that must not be presented as completed functionality.

- Review and finish any remaining Electron lifecycle boundaries after extracting startup orchestration into `src/main/startup.js` and startup failure UI into `src/main/windows/error-window.js`; preserve window, IPC, updater, and startup behavior.
- Complete packaged Windows smoke checks, including verification of the executable name, unpacked native SQLite modules, and in-place update compatibility.
- Run the visual-diff comparison against the captured 0.0.8 baseline and review every changed region.
