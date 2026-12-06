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
