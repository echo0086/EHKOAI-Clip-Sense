# EHKOAI Clip Sense

Windows desktop watcher for live Twitch streams. Pick a channel or use the recent-channel list. The app compares speech, chat activity, vocal excitement and sampled video frames against each channel's baseline. A local reviewer looks for a payoff and checks title drafts against the dialogue.

## First installation

[**Download EHKOAI Clip Sense Setup for Windows x64**](https://github.com/echo0086/EHKOAI-Clip-Sense/releases/latest/download/EHKOAI-Clip-Sense-Setup.exe)

Double-click the installer. It installs the app for your Windows account, checks GPU compatibility and space, installs WebView2 and Visual C++ if needed, verifies the AI files, creates desktop and Start menu shortcuts and opens Clip Sense. No GitHub account is required. The installer is unsigned, so Windows may show a publisher warning.

Use Windows 10 or 11 x64 with an NVIDIA GPU and CUDA 12.4 compatible driver for the bundled inference engine. Allow 10 GB of free space and about 6.5 GB of internet downloads on a fresh PC. Run the installer again to resume interrupted downloads or repair missing files. Exit the app from the tray before reinstalling.

To uninstall, exit from the tray and select **EHKOAI Clip Sense** under Windows Settings → Apps → Installed apps. This removes the app and AI models. Your settings, recordings and saved Twitch session are retained. Disconnect in the app first if you want to revoke Twitch access.

## Building from source

Clone the repository on Windows x64. Keep the Standalone and ClipSenseAI folders together. You need the Microsoft Edge WebView2 Runtime, the .NET Framework 4.x compiler, Windows PowerShell, curl.exe and an NVIDIA GPU with a CUDA 12.4 compatible driver for the supplied inference build. Allow about 10 GB of disk space for downloads, unpacking and local models. Recordings require additional space.

From the repository root in Windows PowerShell, run these commands.

~~~powershell
.\Setup-AI.ps1
.\Standalone\build.ps1
& '.\Standalone\EHKOAI Clip Sense.exe'
~~~

The setup script downloads the five models and three runtime archives listed in [sources.json](ClipSenseAI/sources.json). It checks each file against [checksums.json](checksums.json) before use. The archives stay in .cache so an interrupted setup can resume. Exit the app from the tray before rebuilding or repairing dependencies. The setup script checks saved model files on subsequent runs and can refresh the runtime libraries.

## Using the app

- **Local video** saves WebM clips in the Windows user's Downloads\ClipSense folder. Start with this destination to evaluate a channel without publishing. Use only streams you have permission to record.
- **Public Twitch** requires Twitch authorization and confirmation. Click Connect Twitch and approve in the browser. Keep the panel open and enter the displayed code if Twitch asks. These clips are public. Avoid running another watcher for the same channel.
- **Detection** offers Sensitive, Balanced and Strict. Adjust detection, timing or destination while watching. When title verification fails, accepted clips use **Untitled**.
- **Close to tray** keeps the watcher running in the background. Use the tray menu to restore the dashboard or exit. The app preserves the existing ClipSense settings and recordings directories.

Read the [desktop guide](Standalone/README.txt) for detection, speech and timing details. Speech and image analysis run locally. Twitch playback, authorization and public clipping require network access. Keep account files, WebView profiles, private recordings and local configuration out of Git.

## Updates

Clip Sense checks for updates at startup and every hour while running, including in the tray. Click Update in the popup or dashboard to download, verify, install and restart. During a watch, the restart waits until you stop watching. Later dismisses that version for the current session. No GitHub account is needed. Users of 0.5.8 and earlier should exit from the tray and run the setup EXE once to enable one-click updates.

## Verification and packaging

Run these commands after setup and compilation. The reviewer test uses Node.js and synthetic examples with the local models. It does not need a Twitch account. Run it while the watcher is idle. The packaging command creates the Windows archive used to build the installer.

~~~powershell
.\Setup-AI.ps1 -VerifyOnly
node .\Standalone\tests\reviewer.cjs
.\Installer\release.ps1 -Unsigned
~~~

WebView2 and audio classification notices accompany the bundled libraries under Standalone and Standalone/app/vendor. AI model and runtime license files are in ClipSenseAI. Model files, generated executables, user credentials and stream recordings are excluded from source control.

For a signed build use Installer\release.ps1 -Thumbprint <certificate thumbprint> with Windows SDK SignTool and a trusted code signing certificate in CurrentUser\My. The build signs and verifies the app, AI helper and installer with timestamps. The uninstaller is a copy of the installer. The Windows setup check in Actions uses a separate test folder and registration key. The hosted test skips NVIDIA enforcement, so also test the release on an NVIDIA PC.