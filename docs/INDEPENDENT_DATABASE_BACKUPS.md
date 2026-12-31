# Independent database backups

This repository is public. Database dumps must never be uploaded as GitHub Actions artifacts or committed to the repository.

## What the backup workflow does

The **Independent database backups** workflow runs every day at 02:27 UTC (04:27 in Zambia) and can also be started manually from GitHub Actions. It:

1. Creates a PostgreSQL 17 custom-format dump of the Supabase database.
2. Checks that PostgreSQL can read the archive directory.
3. Uploads the dump and a metadata manifest to a private Cloudflare R2 bucket.
4. Downloads the uploaded dump again and compares its SHA-256 hash with the original.
5. Checks the downloaded archive directory again.
6. Deletes only objects under the **grateful-collective/database/** prefix that are older than 35 days.

The workflow runs only on **main**, has read-only GitHub repository permissions, and does not check out or execute application source code. R2 credentials are scoped to the backup bucket.

## One-time setup

### 1. Create a private R2 bucket

In the Cloudflare dashboard, open **R2 Object Storage** and create a bucket named:

**grateful-collective-db-backups**

Keep the bucket private. Do not enable public access, a public development URL, or a public custom domain.

### 2. Create a bucket-scoped R2 API token

Create an R2 token with **Object Read & Write** access limited to this bucket. Copy its Access Key ID and Secret Access Key. Also copy the Cloudflare Account ID.

Do not paste these credentials into chat, issues, commits, or workflow files.

### 3. Add five GitHub repository Actions secrets

Open **Settings → Secrets and variables → Actions → New repository secret** in this repository, then add:

| Secret name | Value |
| --- | --- |
| **SUPABASE_DB_URL** | Supabase **Session pooler** PostgreSQL connection URI for the production project, including **sslmode=require**. Use the Session pooler, not Transaction pooler. |
| **CLOUDFLARE_R2_ACCOUNT_ID** | Cloudflare Account ID |
| **CLOUDFLARE_R2_BUCKET** | **grateful-collective-db-backups** |
| **CLOUDFLARE_R2_ACCESS_KEY_ID** | R2 token Access Key ID |
| **CLOUDFLARE_R2_SECRET_ACCESS_KEY** | R2 token Secret Access Key |

For **SUPABASE_DB_URL**, copy the URI from **Supabase → Project → Connect → Session pooler** and enter the database password when requested. Do not send the URI or password to anyone. If the password contains URI-reserved characters, use the dashboard-generated connection URI or percent-encode the password component.

### 4. Run the first backup

Open **Actions → Independent database backups → Run workflow**, select **main**, and run it once. A successful run must finish with the R2 upload, checksum round trip, and archive-directory verification all passing.

## Restore safety

A dump is a recovery copy, not an instruction to overwrite production. For a recovery event:

1. Download the chosen **.dump** object and its adjacent **.json** manifest from the private R2 bucket.
2. Verify the SHA-256 hash against the manifest.
3. Restore and validate the dump in a separate, fresh PostgreSQL/Supabase recovery environment first.
4. Confirm the application schema, row counts, RLS policies, functions, and authentication dependencies before planning any production restoration.

Never run a destructive restore against the live production database without a separately reviewed recovery plan and explicit approval. The archive contains database schemas and data; it does not contain the file bodies stored by Supabase Storage. The current private **gc-expense-attachments** bucket was checked during setup and contained zero objects. If files are later stored there, add a separate object-backup job before relying on this database workflow for file recovery.

## Important limitations

The Supabase organization is currently on the Free plan, which does not include Supabase-managed automatic daily database backups. This workflow creates an off-site logical backup instead. It retains approximately 35 days of daily database dumps in Cloudflare R2. It is not Point-in-Time Recovery (PITR), and it does not replace a tested full restore. A full restore rehearsal needs a separate recovery database/project so production is never overwritten.
