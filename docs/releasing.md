# Releasing

Hearth uses `.github/workflows/ci.yml` for validation and `.github/workflows/release.yml` for Windows releases.

## Before a release

1. Update the version in the root and renderer `package.json` files and both lock files.
2. Add the user-visible changes to the top of `CHANGELOG.md` in plain language.
3. Run `npm ci` and `npm ci --prefix src/renderer`.
4. Require green CI: tests, structure check, TypeScript, application build, installer packaging, packaged-file checks, end-to-end run, inventory comparison, and visual comparison.
5. Keep the installer application identifier unchanged so existing installations update in place.

## Publishing

The release workflow runs manually, on a pushed `v*` tag, or after a successful CI run on `main` whose commit message contains `[release]`. It builds the Windows x64 installer and its SHA-256 file. For version 0.0.9 the assets are:

- `Hearth-<version>-Setup.exe`
- `Hearth-<version>-Setup.exe.sha256`

Both files are published as a GitHub prerelease. The updater reads them from the repository configured in `src/shared/brand.js`.

After publishing, check that both assets exist on the release page.

## Renaming the repository to Hearth

Do this once, after the 0.0.9 changes are merged into `main` and CI is green:

1. Rename the repository on GitHub (Settings, Repository name). GitHub redirects the old address.
2. Update the local remote: `git remote set-url origin https://github.com/Averyyyx/Hearth.git`.
3. Change the repository name in the three places that hold it: `src/shared/brand.js` (`repo.name`), the root `package.json`, and `src/renderer/package.json`.
4. Publish a release and check that the installer and checksum are attached and that an installed older version finds the update.
5. Delete merged branches.
