# Protected developer account

The developer account is created explicitly; the server no longer elevates an existing user merely because its email matches an environment variable.

## One-time bootstrap

Set `HEARTH_DEVELOPER_EMAIL` in the server environment if a specific login email is required. If it is empty, Hearth generates a unique `dev-<16 hex characters>@hearth.invalid` address. The `.invalid` domain is intentionally non-deliverable: it is a login identifier, not a mailbox.

Run once against the intended database:

```sh
node src/server/index.js --create-developer
```

The command refuses to create a second developer account or reuse an existing email. It generates a 24-byte cryptographically random password (32 base64url characters), stores only its password hash, and prints the credentials once to the invoking terminal. The password is not written to a file, database column, source code, or application log. Store it in a password manager before closing the terminal.

The account receives the developer flag and Hearth Plus without a renewal date or payment record. Premium access is separate from developer authorization; it does not grant moderation or administrative permissions to other accounts.

## Credential changes

The Developer panel requires the current password before changing the login email or generating a replacement random password. A replacement password is displayed once and cannot be retrieved later. Email changes are audited. Do not put credentials in issue reports, commits, screenshots, or application logs.

The old `HEARTH_DEV_ACCOUNT` startup seeder and its plaintext credential file have been removed. Use the explicit bootstrap command instead.

## Moderation and session revocation

Developer-only friend context actions expose the protected Developer panel and account ban controls. The client can inspect a target account's current ban state only through a developer-authorized endpoint; the server checks the developer flag on every request and rejects self-bans and attempts to ban the protected developer account.

A global account ban increments that user's `auth_version` in the same database transaction as the ban and audit entry. Passport HTTP sessions and Socket.IO handshakes carry the version they were issued with; after the version changes, old sessions remain invalid even if the ban is later lifted. Active sockets are disconnected and voice sessions are removed at ban time.

## Public account badges

The developer can assign or remove the `confirmed` and `partner` badges from a user's context menu. Badge keys are server-validated against the assignable badge registry; the protected `dev` badge is derived from the developer flag and cannot be granted through this endpoint. Every actual grant or removal is written to the admin audit log. The shared user serializer carries assigned badges into friend lists, profiles, server members, voice participants, message authors, and reply previews.

Account bans may be permanent or carry a future expiry timestamp. The server stores UTC timestamps in SQLite's comparable datetime format and treats an expired ban as inactive. A ban notice is sent to active clients and is also returned by the session endpoint after reload; it includes the reason, the expiry/permanent term, and the appeal guidance. Incrementing `auth_version` keeps the original session revoked after expiry or manual unban.
