# Independent database backups

The website repository is public. Database dumps must never be uploaded as GitHub Actions artifacts or committed to the repository. The backup workflow stores data only in a private Cloudflare R2 bucket.

## What the backup workflow does

The **Independent database backups** workflow runs daily at 02:27 UTC (04:27 in Zambia) and can also be started manually from GitHub Actions. It:

1. Uses a pinned Supabase CLI version to create three Supabase-filtered SQL exports: roles, schema, and data.
2. Packs the exports into a compressed **.tar.gz** archive and verifies all three files are present.
3. Uploads the archive and a JSON manifest to the private Cloudflare R2 bucket.
4. Downloads the archive again and compares its SHA-256 hash with the original.
5. Opens the downloaded archive and verifies that all three SQL exports are inside.
6. Removes only objects under the **grateful-collective/database/** prefix that are older than 35 days.

The workflow runs only on **main**, has read-only GitHub repository permissions, and does not check out or execute application source code. R2 credentials must be scoped to the backup bucket.

The SQL exports contain sensitive database information, including authentication-related data. Keep the R2 bucket private and never share downloaded backup files.

## One-time setup

### 1. Create a private R2 bucket

In the Cloudflare dashboard, open **R2 Object Storage** and create a bucket named:

**grateful-collective-db-backups**

Use the standard/global bucket location. Keep the bucket private. Do not enable public access, a public development URL, or a public custom domain.

### 2. Create a bucket-scoped R2 API token

Create an R2 token with **Object Read & Write** access limited to this bucket. Copy its Access Key ID and Secret Access Key. Also copy the Cloudflare Account ID.

The token must be limited to this bucket. Do not paste these credentials into chat, issues, commits, or workflow files.

### 3. Add five GitHub repository Actions secrets

Open **Settings → Secrets and variables → Actions → New repository secret** in this repository, then add:

| Secret name | Value |
| --- | --- |
| **SUPABASE_DB_URL** | Supabase **Session pooler** PostgreSQL connection URI for the production project, including **sslmode=require**. Use the Session pooler, not Transaction pooler. |
| **CLOUDFLARE_R2_ACCOUNT_ID** | Cloudflare Account ID |
| **CLOUDFLARE_R2_BUCKET** | **grateful-collective-db-backups** |
| **CLOUDFLARE_R2_ACCESS_KEY_ID** | R2 token Access Key ID |
| **CLOUDFLARE_R2_SECRET_ACCESS_KEY** | R2 token Secret Access Key |

For **SUPABASE_DB_URL**, copy the URI from **Supabase → Project → Connect → Session pooler**. Use the dashboard-generated connection URI and include the database password only in the GitHub secret. Never send the URI or password in chat. If the password contains URI-reserved characters, use the dashboard-generated URI or percent-encode the password component.

### 4. Run the first backup

Open **Actions → Independent database backups → Run workflow**, select **main**, and run it once. A successful run must finish with the three Supabase CLI dumps, R2 upload, SHA-256 round trip, and archive-content verification all passing.

## Recovery and restore safety

The archive contains **roles.sql**, **schema.sql**, and **data.sql**. It is a recovery copy, not an instruction to overwrite production.

For a recovery event:

1. Download the chosen **.tar.gz** object and its adjacent **.json** manifest from the private R2 bucket.
2. Verify the archive SHA-256 hash against the manifest.
3. Extract the three SQL files in a secure recovery environment.
4. Follow the current Supabase backup-and-restore documentation for the target environment. Restore roles, schema, and data in the documented order, and validate the recovered application before planning any production restoration.
5. Confirm the application schema, important row counts, RLS policies, functions, and authentication dependencies.

Never run a destructive restore against the live production database without a separately reviewed recovery plan and explicit approval. A full restore rehearsal has **not** yet been performed.

The database export does not contain the file bodies stored by Supabase Storage. The current private **gc-expense-attachments** bucket was checked during setup and contained zero objects. If files are later stored there, add and test a separate object-backup process before relying on this database workflow for file recovery.

## Important limitations

The Supabase organization is currently on the Free plan, which does not include Supabase-managed automatic daily database backups. This workflow creates an off-site logical backup instead. It retains approximately 35 days of daily database dumps in Cloudflare R2. It is not Point-in-Time Recovery (PITR), and it does not replace a tested full restore.

Cloudflare R2 includes a free monthly allowance, but usage above the account's free allowance can be billed. Actual charges depend on total storage and request usage across the Cloudflare account. The present database is approximately 15 MB; the full backup size and account-level R2 usage should be checked after the first successful backup.
