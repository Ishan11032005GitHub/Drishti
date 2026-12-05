# Deploy Drishti on Render

The repository includes `render.yaml`, which creates the web application, report worker, Render Postgres and Render Key Value (Redis) together.

## Before deployment

Create a private S3-compatible bucket with AWS S3, Cloudflare R2 or another provider. Keep its endpoint URL, region, access key ID, secret access key and existing bucket name ready. The application encrypts report contents before uploading them. Do not use a public bucket.

## Deploy

1. Open <https://dashboard.render.com/blueprints>.
2. Select **New Blueprint Instance**.
3. Connect `Ishan11032005GitHub/Drishti`.
4. Render detects the root `render.yaml` file.
5. Enter the requested `GEMINI_API_KEY` and S3 values for both the web and worker services.
6. Select **Apply**.

Render builds the Docker image, provisions PostgreSQL and Redis, runs database migrations during startup, and gives the web service an HTTPS `onrender.com` address.

## Verify

Open `https://YOUR-DRISHTI-SERVICE.onrender.com/api/health`. The production response should report `true` for PostgreSQL, Redis, object storage and semantic reasoning.

Render Postgres supports pgvector. Drishti's first startup migration enables the `vector` and `pgcrypto` extensions and creates the production schema.

## Faster demo deployment

For a manager demo without generated report storage, create only a Render Web Service from the GitHub repository and set `GEMINI_API_KEY`. Leave `PRODUCTION_MODE` unset. This runs the consultation and chart interface, but it is not the complete production configuration and does not provide server-side accounts, persistent sessions or reports.
