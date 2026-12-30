# NVM Automation

Watch a Google Drive folder for videos and images, preview them on Windows, and optionally send them to Zernio as unpublished Instagram drafts.

| Goal | Run from the project folder | Result |
| --- | --- | --- |
| Check your media | `launchers/preview/Watch Drive.cmd` | Local thumbnails, video conversion and simulated posts |
| Prepare Instagram drafts | `launchers/drafts/Watch Instagram Drafts.cmd` | Real uploads to Zernio and unpublished drafts |
| Process webhook submissions | [Optional n8n setup](automation/README.md) | A separate worker with a queue and status checks |

**Start with a local preview.** Neither Drive watcher requires n8n, OpenAI or Telegram.

## Windows launchers

Open [launchers](launchers/) in File Explorer. Use **setup** to connect accounts, **preview** for local processing, **drafts** for Instagram uploads and **n8n** for webhooks. The **legacy** folder contains two utilities tied to the original test video.

## 1. Install the Windows tools

Install [Git for Windows](https://git-scm.com/download/win) and [Node.js 24 with npm](https://nodejs.org/en/download). Open a new PowerShell window in the folder where you want to keep the project. Sign in with a GitHub account that has access to this private repository.

```powershell
git clone https://github.com/askokane/nvm-automation.git
Set-Location nvm-automation
node --version
npm.cmd --version
```

Download the [FFmpeg essentials ZIP](https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip). Extract it and copy the folder containing `bin` into `tools` under the repository root. Rename the copied folder to `ffmpeg`. Check both programs from the repository root.

```powershell
.\tools\ffmpeg\bin\ffmpeg.exe -version
.\tools\ffmpeg\bin\ffprobe.exe -version
```

If Windows cannot find an executable, check for an extra folder between `ffmpeg` and `bin`.

## 2. Create your local settings

Run this from the repository root. It preserves an existing settings file.

```powershell
if (!(Test-Path automation\.env)) {
    Copy-Item automation\.env.example automation\.env
}
notepad automation\.env
```

Keep `MODE=dry`. Set the two executable paths as shown below. Paths are relative to the `automation` folder. Add the FFprobe line if it is missing.

```dotenv
MODE=dry
FFMPEG_PATH=../tools/ffmpeg/bin/ffmpeg.exe
FFPROBE_PATH=../tools/ffmpeg/bin/ffprobe.exe
```

Keep the remaining settings in the template. Save the file as `.env`. Keep credentials and generated receipts private.

## 3. Connect Google Drive

1. Select or create a project in [Google Cloud](https://console.cloud.google.com/) and [enable the Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) in that project.
2. Configure [Google Auth Platform](https://console.cloud.google.com/auth/branding). For a personal Gmail account, choose **External** and add your email under **Audience → Test users** while in testing.
3. Open [Clients](https://console.cloud.google.com/auth/clients), create a **Desktop app** client and download the JSON.
4. Copy the values of `installed.client_id` and `installed.client_secret` to `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `automation/.env`. Save and close the editor.
5. Create a dedicated folder in Drive. Open it and copy its URL.
6. Double-click `launchers/setup/Connect Drive.cmd` and paste the URL. Choose the Google account with access to that folder.

The consent screen requests read-only access across Drive. The watcher processes direct children of the selected folder. Wait for **Drive connected. Folder verified.** The connector saves the folder ID and refresh token automatically.

## 4. Preview one file

Double-click `launchers/preview/Watch Drive.cmd` and leave the window open. Upload an MP4, JPEG or PNG up to 100 MB directly into the folder. The watcher scans existing and new files every 30 seconds. A large video may take longer to convert.

In Drive, open the file’s **Details → Description** and save these two lines.

```text
NVM: instagram
A first look inside our studio.
```

Open `launchers/preview/View Previews.cmd` and refresh the page. Look for a thumbnail, media details and **simulated**. A file without a description gets a preview while it waits for a caption and destinations.

For a video preview you can use `NVM: instagram, tiktok, youtube`. The filename supplies the YouTube title. Images support Instagram only. Stop the watcher with **Ctrl+C**.

## 5. Optionally create real Instagram drafts

**This step uploads media even with MODE=dry.** Zernio hosts uploaded media at a public URL. Anyone who can edit this folder can trigger an upload. Review existing files and restrict the folder to trusted contributors before starting.

1. Connect Instagram in [Zernio](https://zernio.com/) and create an API key with access to the intended profile and permission to create posts.
2. Run `launchers/setup/Connect Zernio.cmd`. Paste the key into the hidden prompt, select the Instagram account and type `YES` to save.
3. Stop the preview watcher. Run `launchers/drafts/Watch Instagram Drafts.cmd` and leave it open.
4. Use the exact first line `NVM: instagram` followed by a caption on the next line. The watcher also checks previously uploaded files.
5. Open `launchers/drafts/View Instagram Drafts.cmd` and confirm **Instagram draft verified**. Check the draft in Zernio before publishing it manually.

Keep `automation/drafts` across restarts. Its receipts prevent duplicate drafts for the same account and media. Edit an existing draft directly in Zernio if you change the caption.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Google reports `org_internal` | Use an account in the permitted organization or review the OAuth audience in the project that issued the client. |
| Google reports a disabled API | Enable Drive API in that same project, then run `launchers/setup/Connect Drive.cmd` again. |
| No preview appears | Check the watcher window for scan errors. Verify the folder, file size, format and FFmpeg paths. Subfolders are skipped. |
| A draft is missing | Check the two-line description, selected account and Drive checksum availability. Review the local report and Zernio before retrying. |

## Development

Run the offline suite from the repository root with `npm.cmd --prefix automation test`. The worker uses built-in Node modules. Media tests require FFmpeg. External services are simulated in the suite.

See the [worker and n8n guide](automation/README.md), [workflow JSON](automation/nvm.json) and [design notes](docs/).
