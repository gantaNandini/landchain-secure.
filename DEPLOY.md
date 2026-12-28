> The bundled render.yaml now targets a free temporary demo. For persistent hosting remove TEMPORARY_DEMO, use a paid plan, attach persistent storage and change DATA_DIR before deployment.

# Render deployment and upgrade

Use a private GitHub repository. Upload the extracted project contents with package.json at the root. Exclude all data, .env files, wallets and identity information. The supplied Blueprint requests a persistent disk, which may incur charges. Use one instance and HTTPS.

For a new Render Blueprint use render.yaml. For an existing web service configure these settings manually before deploying. Changing the YAML alone may leave an existing service unchanged.

| Setting | Value |
|---|---|
| Runtime and start command | Node 24 and node server.js |
| NODE_ENV | production |
| DATA_DIR | /var/data on a persistent disk mounted there |
| INSPECTOR_CODE | private initial setup secret |
| STORAGE_KEY | stable secret for the registry and CA |
| ENROLLMENT_KEY | stable separate secret for identity matching and enrollment |

Generate each secret independently using `openssl rand -hex 32`. Store backups of the keys separately from the disk. Keep the same keys across deploys. Changing STORAGE_KEY makes encrypted records unreadable. Changing ENROLLMENT_KEY breaks identity matching. Check /api/health and confirm the expected height after a restart.

## Existing installations
Before replacing an instance, stop writes and save a consistent backup of the entire old DATA_DIR including db.json and ca.json. Attaching a new disk does not copy old data. Restore the backup to an isolated staging volume, configure all keys and set MIGRATE_PLAINTEXT=yes for the first boot of the older plaintext format only. This splits out encrypted blobs and seals the database and CA. Remove the flag and restart. Verify login, chain height, documents and audit before switching. On failure restore the original backup with the old release. Never overwrite the sole copy.

Older identities have no matching tags. Existing certificates remain valid until expiry. Legacy pending accounts require a separate supervised migration. Treat an old publicly exposed setup code and any MFA seeds previously sent to a QR service as compromised. For a class demo use a clean isolated registry and re-enroll with new secrets. Do not promote legacy accounts to a live registry.

## Reviewer enrollment
Production mode requires an operator-issued ticket for every role. An authorized reviewer first checks original evidence through an approved process and confirms the role. On a trusted machine with ENROLLMENT_KEY supplied through a secret manager, run `node lib/enrollment.js`. Provide one JSON object on standard input, then EOF. Synthetic example:

    {"name":"Ravi Kumar","role":"seller","aadhaar":"482177330953","pan":"ABCPK1234F"}

Allowed roles are inspector, seller and buyer. Deliver the resulting code privately. It expires in 24 hours and matches the exact name, role and identifiers. A registered identifier cannot be reused in new tagged accounts. Protect the code as a bearer credential. Never share the signing key. This is manual attestation. No UIDAI or PAN database connection is included.

## Next-day login
Keep automatic date and time enabled on the phone and server. Use a new code from the correct entry, including leading zeroes. Five failures lock the account for five minutes. After a restart log in again. If the browser changed, import the encrypted wallet after authentication. If the registry unexpectedly shows first-time setup, stop writes and verify the mounted disk and backups. A lost database, wallet or Authenticator seed cannot be recreated from a username. No self-service recovery is implemented.
