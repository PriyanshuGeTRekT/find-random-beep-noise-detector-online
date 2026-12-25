<div align="center">

<img src="docs/icon.png" width="96" alt="BeepSnare icon">

# BeepSnare

**Find a random beeping noise: leave this free page listening and it catches the beep you keep missing**

It keeps every beep with its time, pitch and a replay, and counts down to the next one.

**[Open BeepSnare](https://priyanshugetrekt.github.io/find-random-beep-noise-detector-online/)** · [How to use it](#quick-start) · [FAQ](#faq) · [Report a bug](https://github.com/PriyanshuGeTRekT/find-random-beep-noise-detector-online/issues/new?template=bug_report.yml)

[![Tests](https://img.shields.io/github/actions/workflow/status/PriyanshuGeTRekT/find-random-beep-noise-detector-online/test.yml?branch=main&style=flat-square&label=tests)](https://github.com/PriyanshuGeTRekT/find-random-beep-noise-detector-online/actions/workflows/test.yml)
[![Stars](https://img.shields.io/github/stars/PriyanshuGeTRekT/find-random-beep-noise-detector-online?style=flat-square&color=c8841a)](https://github.com/PriyanshuGeTRekT/find-random-beep-noise-detector-online/stargazers)
[![License: MIT](https://img.shields.io/github/license/PriyanshuGeTRekT/find-random-beep-noise-detector-online?style=flat-square&color=c8841a)](LICENSE)
![Runs in the browser](https://img.shields.io/badge/runs%20in-the%20browser-c8841a?style=flat-square)
![no install](https://img.shields.io/badge/-no%20install-c8841a?style=flat-square)
![nothing uploaded](https://img.shields.io/badge/-nothing%20uploaded-c8841a?style=flat-square)

<a href="https://priyanshugetrekt.github.io/find-random-beep-noise-detector-online/"><img src="docs/banner.png" width="100%" alt="BeepSnare: it catches the beep you keep missing"></a>

</div>

> **Not a safety device.** If the beep could be a smoke or carbon monoxide alarm, treat it as real and follow the alarm's manual.

## Why

Something in the room beeps, and it stops before you can find it. A recorder gives you hours of silence to search. An app that shows the sound live only helps while you stare at it. BeepSnare waits for you: it listens for short, pure tones, lets talking and door slams pass, and pins every beep to a board with its time and a replay.

## What you get

- **Reacts to beeps, not to loudness** - it looks for short, steady tones and checks that nothing else sounds with them, the way a voice always does.
- **An evidence tag for every beep** - time, pitch, length, loudness, the gap since the last one, and a sound print drawn from the beep itself.
- **A replay with the seconds before it** - hear what happened just before the beep.
- **A moving sound picture** - each catch is framed, and other loud noises are marked "not a beep".
- **A countdown** - after three beeps of the same sound it looks for the rhythm and counts down to the next one, even if some were missed.
- **Room hunt** - name each spot, wait for one beep there, and see if you are getting warmer or colder.
- **Several sounds at once** - each pitch gets its own letter and rhythm. Press *Ignore* for the microwave you already know.
- **Search a finished recording** - open an audio or video file of up to 45 minutes.
- **Take it with you** - log as CSV, clips as WAV, or a printed case file.

## Open it

| Where | How |
|---|---|
| Phone, tablet, laptop or PC | **[Open BeepSnare](https://priyanshugetrekt.github.io/find-random-beep-noise-detector-online/)**. There is nothing to install and no account |
| Your own copy | Download this repo and open `index.html`, or see [Run it yourself](#run-it-yourself) |

## Screenshots

| | |
|---|---|
| <img src="docs/main.png" alt="The example case: sound picture, countdown and evidence tags" width="420"> | <img src="docs/hunt.png" alt="Room hunt: the kitchen is warmer than the living room" width="420"> |
| The example case: sound picture, countdown and evidence tags | Room hunt: the kitchen is warmer than the living room |
| <img src="docs/detail.png" alt="One beep in detail, with the talking around it" width="420"> | <img src="docs/log.png" alt="The log with a timeline" width="420"> |
| One beep in detail, with the talking around it | The log with a timeline |
| <img src="docs/phone.png" alt="Countdown at phone size" width="220"> | <img src="docs/phone-evidence.png" alt="Evidence tags at phone size" width="220"> |
| Countdown at phone size | Evidence tags at phone size |

All pictures show made-up example sounds.

## Quick start

1. The page opens with an example case, so you see at once what it does.
2. Put the phone or laptop in the room with the beep. Plug it in for a long night.
3. Press **Start listening**, allow the microphone, and leave the page open and in front.
4. Come back later. Tap a tag to see and hear that beep.
5. When the countdown runs, open **Room hunt**, name the spot where you stand, and wait for the next beep. Then try another room. Hold the phone the same way each time.

Nothing is caught? Raise the sensitivity. Too much is caught? Lower it, or press **Ignore** next to that sound.

Keys: `L` start or stop listening · `P` play the newest beep · `Ctrl+Z` undo

## How it works

The engine ([js/engine.js](js/engine.js), no dependencies) makes about 94 spectra per second. It learns the background of the room, follows every narrow peak that stands out, and keeps it only if the pitch stays steady, it starts quickly, it lasts 0.04 to 4 seconds, and hardly anything else sounds with it. Tones that belong together count as one beep. A voice fails this test because it always brings a row of other tones and keeps sliding.

The rhythm is the gap that explains most of the beeps, also when some were missed. Beeps less than 1.6 seconds apart count as one burst.

Loudness is relative: 0 dB is the loudest your microphone can take, so a beep reads something like -35 dB. Compare rooms with the same device only.

## What it cannot do

- Chirps that slide up or down in pitch, clicks and buzzing are not caught.
- Whistling, a piano note or a ringtone can be caught, because they are pure tones too. Music in the room will give false catches.
- A beep made of two equally loud tones at the same moment can be missed.
- A beep that is quieter than the talking or music at that moment can be missed.
- It does not know which device beeps. The hints next to a sound are common patterns, not a diagnosis.
- A web page cannot listen while a phone is locked, and browsers may pause pages in the background. The page shows a warning and logs the gap if this happened.

## FAQ

**Is it really free?**
Yes. No account, no paid version, no ads.

**Why does it say 0.04 to 4 seconds?**
Shorter sounds are clicks without a clear pitch. Longer ones are hums, and they become part of the background.

**Can it hear very high tones?**
Up to 16,000 Hz in theory. In practice your microphone decides, and many are weak above 10,000 Hz.

**How many beeps does it keep?**
The newest 1,000 in the log and the newest 150 with a clip. The screen and the printout list the newest 400; the CSV has all of them.

**Is this AI?**
No. It is ordinary signal processing that runs in your browser.

## Troubleshooting

| Problem | What to do |
|---|---|
| "The microphone is blocked" | Allow it with the icon next to the address, then press Start listening again |
| "The microphone is completely silent" | It is muted, or another microphone is selected in the browser or system settings |
| Quiet beeps are missing | Raise the sensitivity and move closer. Some phones and headsets filter background noise; the page asks the browser not to |
| Listening was interrupted | The browser paused the page. Turn on *Keep screen on*, stay on the page and plug in the charger |
| Room hunt jumps around | Walls and echoes change loudness. Collect two or three beeps per spot and trust big steps |

## What has been tested

- **Engine tests** ([test/engine.test.js](test/engine.test.js)): the example recording holds nine beeps between talking, three door slams, steps and a clinking glass. All nine are found with the right time and with the pitch within 2 percent, nothing else is caught, and the rhythm is right. Tones from 400 to 6,000 Hz at five sample rates are found too.
- **Talking**: about 3.5 minutes of computer voices, dry and with added echo, gave no false catch at the normal setting. In a later check with 3.3 minutes of two other computer voices, one syllable was caught by mistake; the rule was then tightened, and now none is. All rules were tuned with these voices, so real rooms will not be this perfect.
- **Browser tests** ([test/browser.test.js](test/browser.test.js)): Chrome on Windows with a simulated microphone, at 1440 x 900 and 390 x 844, plus layout checks from 360 to 1920 pixels, a case with 1,000 beeps, damaged storage and undo in odd moments.
- **Files**: MP3, M4A, WAV, MP4, MOV and WebM copies of the example gave the same nine beeps in Chrome, and a 44-minute MP3 took about 25 seconds on one PC.
- **Not tested yet**: a real microphone in a real room, real phones, Safari, Firefox, and a whole night of listening. Reports are welcome.

## Privacy

The sound is checked inside your browser. The page sends nothing anywhere: no server, no account, no tracking. The log is kept in local storage and the clips in the browser's database on your device until you start a new case or clear the site data. Clips can contain voices from the seconds before the beep, so listen before you share one.

## Run it yourself

It is plain HTML and JavaScript with no build step.

```bash
git clone https://github.com/PriyanshuGeTRekT/find-random-beep-noise-detector-online.git
cd find-random-beep-noise-detector-online
npx serve .
```

Then open the address it prints. You can also open `index.html` directly.

Tests:

```bash
node test/engine.test.js
npm i --no-save playwright-core && node test/browser.test.js
```

## More free tools by PriyanshuGeTRekT

| Tool | What it does |
|---|---|
| [SofaShuffle](https://github.com/PriyanshuGeTRekT/furniture-arrangement-generator-room-layout) | Free furniture arrangement generator |
| [LateMirror](https://github.com/PriyanshuGeTRekT/delayed-mirror-video-delay-app) | Free video delay app |
| [NegaPeek](https://github.com/PriyanshuGeTRekT/view-old-film-negatives-with-phone) | View old film negatives with your phone |
| [SoundFlip](https://github.com/PriyanshuGeTRekT/SoundFlip) | Switch audio output (headset ↔ speakers) with one hotkey (Windows) |
| [PingPulse](https://github.com/PriyanshuGeTRekT/PingPulse) | Live ping, jitter & packet-loss monitor: is it your Wi-Fi or your ISP? (Windows) |
| [ShortsCut](https://github.com/PriyanshuGeTRekT/ShortsCut) | Turn horizontal videos into 9:16 Shorts, TikToks & Reels (Windows) |
| [MonitorPin](https://github.com/PriyanshuGeTRekT/open-app-on-specific-monitor-windows) | Make any app always open on the monitor you choose (Windows) |
| [DingDetective](https://github.com/PriyanshuGeTRekT/find-usb-device-disconnect-sound-windows) | Find the device behind the random USB disconnect sound (Windows) |
| [SleepWhenDone](https://github.com/PriyanshuGeTRekT/shutdown-pc-when-download-finishes) | Shut down or sleep when a download or program finishes (Windows) |
| [MicLock](https://github.com/PriyanshuGeTRekT/lock-microphone-volume-windows) | Lock your microphone volume so apps can't change it (Windows) |
| [EarGuard](https://github.com/PriyanshuGeTRekT/windows-max-volume-limiter-headphones) | Set a max volume limit per headphone or speaker (Windows) |
| [CursorCage](https://github.com/PriyanshuGeTRekT/lock-mouse-to-monitor-while-gaming) | Lock your mouse to one monitor while gaming (Windows) |
| [SleepSleuth](https://github.com/PriyanshuGeTRekT/why-wont-my-pc-sleep-windows) | Find out why your PC won't sleep and what woke it (Windows) |
| [WinClicker](https://github.com/PriyanshuGeTRekT/WinClicker) | Auto clicker, key presser and macro recorder that works in the background (Windows) |
| [Brightness Tray](https://github.com/PriyanshuGeTRekT/Universal-Monitor-Brightness-control) | Brightness slider for every monitor (Windows) |
| [Solstice](https://github.com/PriyanshuGeTRekT/solstice-pc-game-streaming-sunshine-moonlight) | One-click PC game streaming to a ROG Ally / handheld (Windows) |
| [Claude Profile Switcher](https://github.com/PriyanshuGeTRekT/Claude-Code-Desktop-Switcher) | Several Claude desktop accounts at once (unofficial) (Win · Mac · Linux) |
| [AgentDeck](https://github.com/PriyanshuGeTRekT/AI-harness-Character-creator) | One GUI to configure your AI coding agents (Win · Mac · Linux) |
| [Clash Rekt Bot](https://github.com/PriyanshuGeTRekT/Clashofclans-REKTBOT) | Free Clash of Clans farming bot (Win · Mac · Linux) |
| [Warden](https://github.com/PriyanshuGeTRekT/warden-mac-safety-check-scam-shield) | Safety check + tech-support scam shield (macOS) |
| [Hearth](https://github.com/PriyanshuGeTRekT/hearth-simple-mac-for-seniors) | Simple big-button Mac for seniors (macOS) |
| [Mulligan](https://github.com/PriyanshuGeTRekT/mulligan-undo-deleted-files-mac) | Undo deleted files on Mac (macOS) |
| [MacMate](https://github.com/PriyanshuGeTRekT/macmate-macos-all-in-one-tool) | All-in-one menu bar app (macOS) |
| [LaneFuse](https://github.com/PriyanshuGeTRekT/use-wifi-and-ethernet-at-the-same-time) | Use Wi-Fi, Ethernet and phone data at the same time (Windows, macOS, Linux) |

Videos on the [GET REKT YouTube channel](https://www.youtube.com/channel/UCMAALSgiUMjkYTxhzrQhMsg).

## Credits

Fonts: Big Shoulders Stencil, Courier Prime and Barlow Semi Condensed, all under the [SIL Open Font License](fonts/OFL.txt). The spoken lines in the example are computer voices made with Kokoro-82M (Apache-2.0).

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 PriyanshuGeTRekT
