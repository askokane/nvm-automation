# Worker and n8n setup

[Start with the Windows setup guide](../README.md) to install Node, create `automation/.env` and configure FFmpeg. The workflow below uses webhooks. The Drive watchers run independently.

## Start a local dry run

1. From PowerShell in the repository root, generate a worker key with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Save it as `WORKER_KEY` in `automation/.env`. Keep `MODE=dry`, `PORT=8787` and `BRAND_FILE=brand.example.json`.
2. Run `launchers/n8n/Setup NVM.cmd` once. It downloads Node 24, checks the archive checksum and installs n8n under `tools`. Allow network access to Node.js and npm.
3. Open `launchers/n8n/Start worker.cmd` and `launchers/n8n/Start n8n.cmd`. Leave both windows running. Check that the worker reports dry mode.
4. Open [local n8n](http://localhost:5678) and finish account setup. Run `launchers/n8n/Connect NVM.cmd` once. It imports [nvm.json](nvm.json) and creates two Header Auth credentials in the local n8n database.
5. Refresh n8n. Open **NVM Drive publishing** and click **Publish** to activate the webhooks and schedule.
6. Run `launchers/n8n/Test NVM.cmd`. Expect **Passed. Instagram post simulated.** The scheduler advances one stage every ten seconds. Allow about 90 seconds with an empty queue.

For subsequent sessions, start both services again. Keep `.env.connect` private. It holds the caller key and credential references. If you change the worker key, update the NVM Worker credential too.

## Submit your own dry run

Send JSON with the `X-NVM-Key` header using the caller value in `.env.connect`. Use the production webhook URL registered for **Receive post**. The [test client](dry-test.mjs) shows how to resolve the local URL.

```json
{
  "fileId": "demoVideo42",
  "platforms": ["instagram", "tiktok", "youtube"],
  "caption": "Welcome to the studio.",
  "title": "Studio tour",
  "mime": "video/mp4"
}
```

Send the returned ID as `{"id":"your-job-id"}` to **Check job** with the same header. Expect `done` and simulated platform results. A repeated file ID returns the original job. Use a new ID for another test.

## Operations

- The local worker listens on 127.0.0.1. Calls to `/submit`, `/status`, `/tick` and `/resume` require the Authorization header with `Bearer` followed by a space and the worker key.
- A paused job can resume with a POST to `/resume` containing its ID. Supply a corrected `input` object with the same file ID before any platform has received a post.
- An uncertain submission requires checking Zernio against the stored external ID before retrying. Preserve SQLite databases, media and receipts. Each queue allows one worker.
- Review the [brand example](brand.example.json). The voice guides generated captions. Blocked terms apply to captions and YouTube titles.
- Supplied captions skip AI. Optional worker features use `OPENAI_API_KEY` for generated captions and `TELEGRAM_TOKEN` plus `TELEGRAM_CHAT_ID` for failure alerts.

## Live publishing

**MODE=live can publish immediately to the configured accounts.** Keep dry mode for previews and the standalone Instagram draft watcher. Live jobs use a separate database. Validate account permissions, platform settings and content with dedicated accounts before enabling live publishing.

Run `node --env-file=.env check.mjs` from the automation directory to inspect the full live configuration. It may report missing optional AI or Telegram settings. It does not verify credentials over the network.
