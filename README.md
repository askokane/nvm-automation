# NVM Automation

Turn an MP4, JPEG or PNG in Google Drive into a local preview or an unpublished Instagram draft. A separate n8n workflow handles authenticated submissions, scheduled processing and job status checks.

## Choose a workflow

| Windows launcher | What it does |
| --- | --- |
| Watch Drive.cmd | Reads Drive, converts media locally and simulates selected destinations. |
| Watch Instagram Drafts.cmd | Uploads eligible files to Zernio and creates real Instagram drafts. |
| Start worker.cmd and Start n8n.cmd | Runs the HTTP worker and n8n. Keep the worker in dry mode for tests. |

**The draft launcher uploads real media even with MODE=dry.** Only use a trusted folder. The hosting service gives uploaded media a public URL. No launcher needs to publish a public post to test drafting.

## Get started on Windows

1. Install Node.js 24 or 26 with npm. Run the following commands from the repository root in PowerShell.

```powershell
Set-Location automation
Copy-Item .env.example .env
node -p "require('node:crypto').randomBytes(32).toString('hex')"
npm.cmd test
```

2. Put the generated value in WORKER_KEY in your private automation/.env. Keep MODE=dry. Install FFmpeg and FFprobe under tools/ffmpeg/bin or set FFMPEG_PATH and FFPROBE_PATH in .env. Real conversion tests require FFmpeg.
3. Enable the Google Drive API and create a Google desktop OAuth client. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env. Run Connect Drive.cmd, supply the folder URL and authorize read-only access.
4. Start Watch Drive.cmd. Add a file to the connected folder. Put the following two lines in its Drive description, then open View Previews.cmd.

```text
NVM: instagram
A quick look inside the studio.
```

5. For real drafts, stop the preview watcher, run Connect Zernio.cmd and select an Instagram account. Start Watch Instagram Drafts.cmd. It scans existing files too. View Instagram Drafts.cmd opens the local results.

## Architecture and operations

The watchers poll Drive independently of n8n. SQLite stores checkpoints and retry history. FFmpeg converts video and FFprobe inspects it. The draft path checks the destination, caption and source checksum before uploading, then reads back the draft. Keep receipts and databases between restarts.

For n8n, Setup NVM.cmd downloads a separate Node 24 runtime and n8n through npm. Start the worker and n8n, finish local account setup, then use Connect NVM.cmd to import [the workflow](automation/nvm.json). See the [operations guide](automation/README.md) for tests, limitations and recovery.

Drive and Zernio require network access. OpenAI caption generation and Telegram alerts are optional worker integrations. Tests use mocked services and local media. Local credentials, databases, downloaded binaries and media are excluded from Git.

