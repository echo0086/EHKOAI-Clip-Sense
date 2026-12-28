EHKOAI Clip Sense • Windows x64 • 0.6.0

Use the EHKOAI Clip Sense shortcut or run Standalone\EHKOAI Clip Sense.exe. Keep the app directory and its neighboring ClipSenseAI directory together. The app uses the Microsoft Edge WebView2 runtime installed on this PC. Google Chrome, the extension and the old desktop monitor can all be closed.

1. Enter a live Twitch channel or its URL. Select Sensitive, Balanced or Strict. Adaptive timing follows the reaction. Fixed timing waits 10 or 30 seconds before review. Manual clips remain immediate.
2. Local video saves WebM files to Downloads\ClipSense without signing in. Use Clips folder to find them. Only capture streams you have permission to record.
3. For native clips, select Connect Twitch, then approve the request in your browser. If needed, enter the displayed code at https://www.twitch.tv/activate on a phone or computer. Keep the panel open until connected. Choose Public Twitch and confirm automatic publication before watching. Account renewal uses Windows-protected credentials. Check the Twitch account panel for Automatic renewal on. The app checks at launch, every 55 minutes and around token expiry. A failed check retries after two minutes and on reconnection. Revocation, expired refresh credentials or changed permissions may require a new sign-in. The Twitch website in the player has its own session. Learning, history and sign-in are independent of Chrome.
4. Start watching opens a second window for the Twitch player. Keep both windows running. The player starts muted but the AI receives stream audio. Leave chat expanded. Ads and interruptions can pause analysis. If playback stalls or the channel changes, stop and restart watching.
5. The graph shows the score and moving threshold. Clip now requests a manual clip. Rate clips with Good clip or Miss to personalize detection. Closing the player stops watching. With Close to tray enabled, closing the dashboard hides both windows and keeps watching. Public clips already submitted can still finish. Stop any old extension watcher first to avoid duplicate clips.

Recent channels and live controls
Use the arrow in Channel to pick from the last twelve channels. Type to filter or paste a Twitch URL. Arrow keys and Enter work as well. Clearing the menu leaves saved clips and learning data intact.
You can change detection mode, timing or destination during a watch. Timing applies to new clips. A destination change waits for a pending clip. Public Twitch requires a connected account and confirmation. The app starts in Local video after a relaunch.
Click the tray icon or reopen the shortcut to restore the dashboard. Right-click the tray icon to open the recordings folder or exit. Uncheck Close to tray to make the dashboard close button exit instead.

Updates
Clip Sense checks for updates at startup and every hour while running, including in the tray. Click Update in the popup or dashboard to download, verify, install and restart. During a watch, the restart waits until you stop watching. Later dismisses that version for the current session. No GitHub account is needed. Users of 0.5.8 and earlier should exit from the tray and run the setup EXE once to enable one-click updates.

The local AI helper runs only when needed. The optional chat preview is held in memory. The app stores aggregate learning, settings and recent clip entries under the current Windows user's local application data. The embedded Twitch site has its own site storage. Local recordings include the stream's audio and video.

Scene review
The standalone app keeps about one minute of reduced-size frames in memory while watching. It samples up to six images from the intended clip window along with nearby speech. It checks the candidate title against the footage before requesting a Twitch clip. Twitch uses its own live timing, so the final cut can differ. Existing posts are unchanged.

Sensitive, Balanced and Strict still control the trigger. A second review can recover an unclear or routine decision when the scene has a payoff, two signal groups support the trigger and a specific title is available. Automatic publication skips duplicates and spam. Hover the Activity counts for the reasons. Recovery counts track decision changes, not confirmed uploads.

Speech recognition
The desktop watcher captures the stream mix continuously at 16 kHz. Whisper Small English reads up to six seconds every three seconds. A lighter English model can catch up under load. Speech processing reduces low rumble and boosts quiet sections without changing playback or recorded audio. Speech recognized means recent words were detected. Speech cues measures phrases associated with highlights. Normal conversation can be recognized with a zero cue score. Game dialogue, multiple speakers and background music may affect accuracy. No microphone or cloud transcription service is used.

Playback quality
When playback starts, EHKOAI Clip Sense selects 1080p in the Twitch player, preferring the highest frame rate at that resolution. If 1080p is unavailable, it selects the highest listed resolution. You can change quality manually afterward. Local video exports remain 720p.

Dialogue-based titles
ClipSense separates the earlier conversation from the reply around the trigger. The writer looks for changes in expectation, dry humor and callbacks. It drafts a playful title and a straightforward alternative. Details heard in both speech passes get priority, especially when a title connects the setup with the payoff. The checker compares drafts against the original speech. A prediction or joke alone does not establish an in-game result.
ClipSense replays up to twenty seconds of the stream audio locally at review time. A dedicated local text model proposes titles from the conversation. The visual check can flag contradictions, but cannot supply alternative titles. Accepted clips use Untitled when no title passes verification, including automatic Twitch clips and local recordings. The longer speech pass and title verification add a few seconds to capture timing. The live Twitch cut can differ from the reviewed passage.

Automatic clip starts
The local dialogue model reviews the exchange before titles are written. It classifies the moment as a highlight, routine activity, a duplicate, spam or unclear. A separate visual check can confirm a payoff or flag a promotion.
The desktop watcher scores speech cues (25), chat reactions (18), vocal excitement (22), visible action (20), chat speed (10) and loudness (5). Missing sources are excluded. Two types of evidence must line up for a normal trigger. Chat activity and emotes count once. Loudness alone never starts a clip. Spoken requests and two independent chat requests still have priority. An ambiguous reaction can prompt a quick dialogue review before the trigger. Its result can contribute one speech cue. The usual full review still runs before saving.

Sensitive uses a five-second window, Balanced four and Strict three. Balanced and Strict normally require two consecutive qualifying checks. Strong bursts can qualify immediately. Strict always uses a threshold of 55. Sensitive and Balanced start at 55 and 75 and adapt toward the 89th and 94th percentiles of recent background scores with margins of 4 and 7. Their bounds are 24–60 and 36–74. The app learns after 30 usable scores and reaches full personalization at 60. It retains up to 600 background scores and limits abrupt changes. A channel with an established baseline warms up for eight seconds, a new one for fifteen.

Adaptive timing targets 10 seconds of setup for a scare, 13 for a reaction, 17 for gameplay and 25 for conversation, plus up to seven seconds for signal timing. The app waits for the reaction to finish and compensates for review time up to a 60-second target. Local video uses the closest available recording with a preference for preserving the setup. The beginning of a stream, interruptions and Twitch timing may shorten the available lead-in. Fixed timing waits 10 or 30 seconds before review. The 30-second option targets 20 seconds of setup, plus the wait and review time up to the 60-second limit. Its dialogue replay stays centered on the original trigger. Manual clips remain immediate. The activity feed shows why a trigger fired.

After a rejected review the detector can consider a fresh burst after 8, 11 or 15 seconds depending on mode. Accepted clips still impose a 40-second cooldown.
