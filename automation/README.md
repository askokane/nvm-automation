# NVM publishing prototype

## Automatic Instagram drafts

Start **Watch Instagram Drafts.cmd** from the project folder and keep its window open. Stop with Ctrl+C. This is a standalone watcher and does not need n8n. Leave MODE=dry. This launcher explicitly enables real Zernio media uploads and draft creation while the worker stays dry. **Watch Drive.cmd** remains a separate simulation. Close it to avoid processing the same videos twice.

The draft watcher scans the connected folder every 30 seconds, including files already present. It selects MP4, JPEG or PNG files up to 100 MB with a Drive SHA-256 checksum and a description formatted like this:

    NVM: instagram
    Our new studio tour is here.

Set the description last. Anyone who can add or edit files in that folder can trigger a Zernio upload. Only use a folder with trusted contributors. Zernio hosts uploaded media at a public URL even when the post is a draft. A draft does not appear on the public Instagram feed. No AI, scheduling or live publish calls are used.

Open **View Instagram Drafts.cmd** for local results. The watcher checks each saved draft in Zernio. For a paused job, read the error and check Zernio before taking further action. The original Wheres-Pip Drive ID and its original media checksum are excluded. Other media gets one draft per Instagram account and original file checksum. Caption edits do not modify an existing draft. Edit it directly in Zernio instead.

Keep automation/drafts private and preserve its database and receipts across restarts. Removing these files can cause duplicate drafts. If a post ID was saved but verification failed, check the existing Zernio draft before retrying. The watcher never edits or deletes a remote post.

## Drive preview without live publishing

Run **Watch Drive.cmd** from the NVM folder and leave it open. It requires MODE=dry and runs separately from n8n and the worker. It scans all existing and new MP4, JPEG and PNG files directly in the connected Drive folder every 30 seconds. Subfolders are excluded. Keep files under 100 MB. Use a dedicated folder. Each new Drive version, including a description edit, creates a separate local copy. Files persist in automation/previews and consume disk space.

Open **View Previews.cmd** and refresh the page for results. A bare upload produces a poster and technical details. To simulate posting, edit the file's Description in Google Drive. Put destinations on the first line and your own caption below it, for example

```text
NVM: instagram, tiktok, youtube
Come behind the scenes at our studio.
```

For photos use only Instagram. The video filename without its extension supplies the YouTube title (up to 100 characters). If paused, fix the description or replace the file to create a new version. The watcher never forwards jobs to the live queue. It contacts Google for authorization and Drive reads only. Stop with Ctrl+C. A successful scan prints the supported file count. A connection error means the scan did not complete.

## Local verification

From automation run `npm.cmd test` with Node 26. No package installation is needed for the worker. The HTTP test starts an isolated dry worker on a free port, submits a job, corrects it, restarts the process and verifies three simulated posts. It exercises worker endpoints directly. The n8n workflow still needs an import and execution test.

Copy .env.example to .env and fill it locally. Generate a worker key using the command below. Keep MODE=dry during setup. Run `node --env-file=.env check.mjs` to check required settings for the full live feature set. It exits nonzero for missing settings or encoders and makes no API calls. Run `node --env-file=.env server.mjs` to start the worker. Shell variables override .env, so check the mode in the startup log. Never share .env.

Run one worker from this directory with Node 26 and n8n on the same host, outside containers. The worker binds to loopback. A container has its own loopback and needs separate networking.

## Dry run

1. In PowerShell run the following. Copy the printed temporary key into the worker credential in n8n.

```powershell
$env:MODE = 'dry'
$env:WORKER_KEY = node -p "require('node:crypto').randomBytes(32).toString('hex')"
Write-Output $env:WORKER_KEY
node server.mjs
```

2. Import nvm.json. Assign one Header Auth credential to both webhook triggers with a private caller key in the X-NVM-Key header. Assign a separate Header Auth credential to all three HTTP Request nodes with header Authorization and value `Bearer YOUR_WORKER_KEY`. Keep the worker key private. Activate the workflow in a test instance.
3. POST JSON with X-NVM-Key to the production URL shown by **Receive post**. Dry mode simulates media and all remote services.

```json
{"fileId":"drive123","platforms":["instagram","tiktok","youtube"],"caption":"Welcome to the studio","title":"Studio tour","mime":"video/mp4"}
```

4. POST `{"id":"returned-job-id"}` to **Check job** with the same caller header. Each scheduled tick advances one stage across the queue. Allow about two minutes for this example. Expect done with simulated results. Reusing a Drive ID returns the existing job even if the caption changes. Use a separate Drive file for a new post.
5. Run `npm.cmd test` from this directory for offline tests.

## Automatic captions and conversion

Omit caption to generate separate copy for each destination. Try this in dry mode with a new ID.

```json
{"fileId":"demoVideo42","platforms":["instagram","tiktok","youtube"],"title":"Studio tour","brief":"Show the recording setup"}
```

Live video processing requires FFmpeg with libx264, AAC and MP3 encoding on PATH or FFMPEG_PATH pointing to the executable. MP4 is converted to H.264 with optional AAC. Supplied captions skip AI. Otherwise the worker sends extracted speech to OpenAI and uses the transcript, first frame, title and brief for each caption. Images use one resized preview. Set silent to true for video without narration to skip transcription. Audio over 24 MB pauses the job. Check job returns captions.

Set OPENAI_API_KEY for generated captions. TRANSCRIPTION_MODEL defaults to gpt-transcribe and CAPTION_MODEL to gpt-6.3-astra. See [transcription](https://developers.openai.com/api/docs/guides/speech-to-text) and [vision inputs](https://developers.openai.com/api/docs/guides/images-vision). Verify model access before live use.

Copy brand.example.json for each client and set BRAND_FILE to the copy's path. This overrides BLOCKED_TERMS. Voice is prompt guidance. Blocked substrings are enforced on captions and YouTube titles. Settings are captured at validation. Run a separate worker per client with a unique CLIENT_ID, PORT, WORKER_KEY, folder and accounts. Duplicate the n8n workflow with unique webhook paths, credentials and matching worker port. Keep CLIENT_ID stable to preserve deduplication.

Set TELEGRAM_TOKEN and TELEGRAM_CHAT_ID to enable best-effort alerts on paused or uncertain live jobs. Alerts contain only ID, status and stage. Delivery failures go to the worker console. No automatic alert retries.

## Live integration checklist

Live mode publishes automatically. Keep the webhook private and use TLS. Validate the workflow in n8n and check account-specific permissions and required platform settings before switching. Stop the worker and set these environment variables securely before restarting.

- MODE=live uses a separate live.sqlite database. Dry jobs never roll over.
- DRIVE_FOLDER is the allowed direct parent folder ID. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN for [automatic access token renewal](https://developers.google.com/identity/protocols/oauth2/web-server). Alternatively set only DRIVE_TOKEN and replace it manually on expiry.
- ZERNIO_KEY and the selected INSTAGRAM_ID, TIKTOK_ID or YOUTUBE_ID identify one brand's connected accounts. The worker uses [Zernio v1 uploads](https://docs.zernio.com/media/get-media-presigned-url) and [posts](https://docs.zernio.com/posts/create-post). Verify response fields against your account.
- BLOCKED_TERMS is a JSON array of disallowed caption substrings. An empty array disables that check.
- Only MP4 for all three platforms and JPEG/PNG for Instagram are enabled. Maximum 100 MB. Supply a caption up to 2,000 characters and a title for YouTube. Live mode reads MIME from Drive.

## Recovery and gaps

Inspect jobs through Check job and the SQLite history table. Transient failures back off from 30 seconds up to five attempts. POST to the local worker /resume with the worker Authorization header and job ID as above for a paused job. Optionally include an input object with the same fileId before any posts exist to restart validation. An uncertain job requires manual reconciliation against Zernio and database repair. Never blindly resend. A stalled platform can delay later status checks.

Database and media paths resolve under automation. One process holds each queue lock. Zernio posts carry a stable per-platform Idempotency-Key and an externalId of JOBID-PLATFORM for reconciliation. Pending checks rotate between platforms and pause after 60 polls per platform. Never assume an uncertain post failed.

Protect the database and media directory, including transcripts, audio and frames. Files persist until manually removed after completion. This prototype lacks automatic cleanup, full brand and platform checks, text-only routing and automated reconciliation. File signatures are basic checks only. Test with dedicated accounts before production.

