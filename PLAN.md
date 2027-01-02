# rustydeck: build plan for Claude Code

![rustydeck icon](assets/icon/rustydeck-512.png)

**rustydeck** turns an iPad into a customizable control deck, or an extra monitor, for a Windows PC.
One Windows program serves a web app that the iPad opens in Safari and keeps on its Home Screen.

---

## 1. Instructions for Claude Code

Read this whole file before starting any phase.

1. **Do one phase at a time.** Do not start the next phase until the owner says so.
2. **The owner does not write code.** You write everything. Give them only short, numbered steps, with exact button names or commands to paste.
3. **Flag spec changes.** If something here is wrong, outdated or a bad idea, say so, suggest the change, and wait for a yes. Then update this file.
4. **Check the facts marked "Verify".** They come from planning, not from testing.
5. **End every phase like this:**
   - Run the automated checks, and have the owner run the "You test" list on the real PC and iPad.
   - Update the status table in section 10.
   - Write `docs/HANDOFF.md`: what works, what doesn't, decisions made, and the exact next step for a new agent.
   - Say "Phase N is complete", and give the prompt that starts the next phase.
6. **Never claim that something works on Windows or iPad unless it ran there.** Say what is untested.
7. Commit in small steps. Use a branch and a pull request for each phase. **Before building, look at all branches on GitHub for a newer version than in `main`** (`Cargo.toml` has it), and start from that one. `main` may be behind, and this file with it.

---

## 2. What the owner asked for

- Use the iPad **as an extra monitor or as a deck**, and switch between the two easily.
- **Web or native, whichever works best and is easiest.** Decision: web app.
- **Free.** No Mac, paid Apple account, subscription or cloud service.
- The deck controls **apps, shortcuts, macros, media and PC stats**.
- A **custom rustymix interface** on the deck.
- Pages change **both ways**: automatically with the active PC app, and by swiping.
- **Better design and customization than existing deck apps.** This is the main reason the project exists.

### Owner's setup

- Windows PC with an MSI RTX 5070 Ti, and an iPad Pro. No Mac.
- iPadOS 27, and an iPad without mobile data (Wi-Fi only).
- Windows 11, version 25H2 or newer. The PC is on Ethernet. Smart App Control was not found on it. No VPN.
- SteelSeries Arctis 7+ with a ChatMix wheel.
- **rustymix**, the owner's audio mixer in Rust: https://github.com/AymericHebert/rustymix

Ask the owner questions with a form, not as a list in the chat.

### Name and icon (decided by the owner)

- The name is **rustydeck**, always lower case. Use it for the repository, `rustydeck.exe`, the window and tray text, the Home Screen label and the settings folder.
- The icon is a screen with three deck buttons under it, in the same charcoal, white and coral style as rustymix. **Look at `assets/icon/rustydeck-512.png` before any design work.** Don't redraw or replace it without asking.

| File in `assets/icon/` | Use |
|---|---|
| `rustydeck.ico` | Program and installer icon, 16 to 256 px |
| `tray-on-dark.ico`, `tray-on-light.ico` | Tray icon for a dark or a light taskbar |
| `apple-touch-icon.png` | iPad Home Screen icon (180 px, square: iPadOS rounds the corners) |
| `web-192.png`, `web-512.png` | Web app manifest |
| `rustydeck.svg` | Main source, and the logo inside the app |
| `rustydeck-small.svg` | Bolder drawing for 32 px and below |
| `rustydeck-square.svg` | Source of the square icons |

Icon colours: charcoal `#3A3940` to `#242429`, white `#FFFFFF`, coral `#FF8B66` (`#C4431A` on light backgrounds).

### Not in version 1

- Native iPad app, App Store release, or access from outside the home network
- Plugin store, OBS or RGB controls. Discord was on this list too, until the owner asked for it: see Phase 4b
- Apple Pencil pressure

---

## 3. Main decisions

| Topic | Decision | Why |
|---|---|---|
| Connection | Wi-Fi, over `https` with a certificate made on the PC | The screen can stay on, and the traffic is encrypted. Tested on the owner's iPad |
| Address | The PC's name (`https://pc-name.local:47801`) | The PC's number can change, and would break the Home Screen icon. The certificate covers only the name |
| Licence | MIT, like rustymix | |
| iPad side | Web app in Safari, added to the Home Screen | No Mac, signing or App Store |
| PC side | One Rust `.exe` with a tray icon and the web files embedded | Same language as rustymix; nothing else to install |
| Server | `axum` + `tokio`, with a WebSocket for live updates | Mature and small |
| Windows features | Microsoft's `windows` crate | Covers audio, media, input and screen capture |
| Web UI | TypeScript + Vite, with Svelte | Small and fast on iPad, with dragging and animation built in |
| Settings | JSON files with a version number in `%APPDATA%\rustydeck\`: `deck.json` for the pages, `devices.json` for paired iPads, `discord.json` for the connection with Discord | Easy to back up and migrate. Sharing your pages never shares your iPads |
| Builds | GitHub Actions on `windows-latest` | The owner needs no build tools |

```
iPad (Safari web app)                      Windows PC (rustydeck.exe)
  Deck / Mixer / Monitor  <--WebSocket-->   server + pairing
                                            actions: apps, keys, macros
                                            media, stats, active app
                                            rustymix link  <--> rustymix.exe
  <video>                 <--WebRTC------   screen capture + H.264
```

### Traps to know about

- **Plain `http://` on a home network is not a "secure context".** Screen Wake Lock and service workers don't work there. That is why rustydeck uses `https`. Plain `http` stays only for installing the certificate on a new iPad, and for the PC page, which opens only on the PC itself.
- **The certificate lasts about two years**, and is made again when the PC is renamed. The iPad then needs the new one. Warn the owner in time.
- **A Home Screen web app has its own storage**, separate from Safari's. Pairing done in Safari is lost when the icon is opened. Keep the pairing key in the saved address after `#`, which is never sent to the server. Tested in Phase 0: the key survives Add to Home Screen.
- **Apps running as administrator ignore simulated keys** from a normal program. Show a clear message. Don't run rustydeck as administrator to avoid it.
- **Some games and anti-cheat systems block simulated input.** Never try to bypass them.
- **CPU temperature usually needs a kernel driver.** Don't ship one. Ask **Argus** first, which the owner has, through its own connection for AI programs (MCP). Ask LibreHardwareMonitor second. If neither tells it, leave it out. GPU temperature comes from NVIDIA's NVML.

---

## 4. Security rules (every phase)

rustydeck can start programs and press keys, so treat it as sensitive.

- Nothing works before pairing. The PC shows a QR code, plus a short code that expires and locks after a few wrong tries.
- Each iPad gets its own long random key. The PC stores only a hash and can remove a device.
- Check the `Host` and `Origin` headers so that a website can't talk to rustydeck.
- The iPad sends the **ID of a saved action**, never a raw command. Four things are fixed commands instead: the volume; play, pause, next, previous and seek for the music; and for the call in Discord, mute, deafen, leave, join the last channel, and how loud somebody in it is. The mixer has fixed commands too: the volumes and mutes, ChatMix, moving an app to another category, and starting rustymix.
- Only the PC changes the deck. Its window opens only on the PC itself. An iPad can't edit, and nothing for editing answers there. It hears only the names of actions, never what they do, and never the name of a program on the PC. **One exception:** the mixer shows the names and icons of the apps that rustymix shows, only to paired iPads, and only while a mixer is in view.
- Accept local-network connections only. The firewall rule covers **Private** networks only.
- While Windows is locked, the deck can only change the volume, control the music or put the PC to sleep. The mixer's faders, mutes and ChatMix work too. Moving an app and starting rustymix don't.
- No telemetry. Never log keys, typed text, macro contents, names of programs that are open, or songs.
- Show a visible tray indicator while the screen is being streamed.

---

## 5. Design goals

Existing decks look like grids of identical icons. This one should feel like a control surface designed for a large touch screen.

- **Look:** related to rustymix through its colours, with System, Light and Dark themes. Read `src/look.rs` in rustymix for its palette, and start from the icon in `assets/icon/`. **The owner chose the design Glass in Phase 1. Follow `docs/DESIGN.md` for everything that is shown.**
- **Tiles in different sizes:** 1x1, 2x1, 1x2, 2x2 and wide. Not only buttons.
- **Tile types:** button, toggle, slider, dial, stat graph, now playing, clock, mixer channel, folder, and the call in Discord.
- **Swiping:** sideways always changes the page, also when the finger starts on a tile. A tile can have its own actions for swiping up and down.
- **Customize each tile:** icon, emoji or own image; label; colour; background; size; what tap, hold, swipe up and swipe down do.
- **Customize each page:** tile size (large, normal, small), wallpaper, linked apps. No accent colour: Glass uses colour only where it means something.
- **Edit only on the PC** (the owner's choice after trying 0.5.0): one window that feels like a Windows program, with the pages and new tiles on the left, the iPad in the middle and what is chosen on the right. Drag to move, pull a corner to resize, right-click for a menu, and the usual keys. Undo and redo.
- **Feedback:** every touch reacts at once. Show whether an action succeeded, failed or is running.
- Touch targets of at least 44 pt. Works in landscape and portrait. Readable from arm's length.

---

## 6. Phases

### Phase 0: Project setup and risk checks

**Goal:** an `.exe` built by GitHub that shows a page on the iPad, and answers to the riskiest questions.

- Ask the setup questions in section 2.
- Use the icons in `assets/icon/` for the `.exe`, the tray and the iPad Home Screen.
- Create the project, tests, lint checks and a GitHub Actions build. Use a manual "Run workflow" button for releases.
- Tray icon with Open, Show QR code and Quit.
- A test page with a live connection that reconnects after Wi-Fi drops or the PC sleeps.
- Test on the real iPad: Home Screen full-screen mode, whether storage survives, and round-trip delay.
- Check whether Safari can play a small WebRTC test video over plain `http://`. **Verify**: Phase 6 depends on it.

**You test**
1. Download the `.exe` from GitHub and open it.
2. Scan the QR code with the iPad.
3. Add the page to the Home Screen and open it from there. The rustydeck icon shows there, and in the PC tray.
4. Turn the iPad's Wi-Fi off and on. The page reconnects by itself.

**Done when** all four work and the results are in `docs/DECISIONS.md`.

### Phase 1: Design prototype

**Goal:** agree on the look before building features.

- Make **three clearly different directions** with fake data, all openable on the iPad.
- Each shows a deck page, edit mode, the mixer (Game, Chat, Media, Aux and Mic) and the now-playing tile, in light and dark.
- The owner picks one, or mixes parts.
- Turn the choice into reusable colours, spacing, tiles and animations. Record it in `docs/DESIGN.md`.

**You test:** open all three on the iPad, try them with your hands, and choose.

**Done when** the owner approves one direction. **Do not continue without that.**

### Phase 2: Pairing and a working deck

**Goal:** buttons that do useful things.

- A guided setup for a new iPad: install the certificate over plain `http`, then pair over `https`. After this, plain `http` does nothing else for the iPad.
- Pairing and device removal, following section 4.
- Pages, folders, swipe navigation and saved layouts.
- Actions: open an app, file, folder or website; switch to an app that is already open; press a shortcut; type text; run a macro with delays.
- System actions: lock, sleep, screenshot, volume, show desktop. Ask for confirmation before shutdown or restart.
- Starter pages so that the deck is useful on first launch: programs that every Windows 11 PC has, Discord, Steam and Spotify if they are installed,
  a website, folders, shortcuts and a macro. Choosing other programs comes with the editor in Phase 3.
- The deck shows only what works. Music and stats return in Phase 4, and the mixer in Phase 5. Until then, their design is on a separate example page.
- Remove the connection and video test page of Phase 0, because it works without pairing.

**You test**
1. Pair the iPad. An unpaired phone or browser must be refused.
2. Open an app, a website and a folder.
3. Use a shortcut such as Ctrl+C, and a macro with two steps.
4. Restart the PC and check that everything is still there.

**Done when** the list passes and there are automated tests for pairing, refused devices, and saving and loading.

### Phase 3: The editor

**Goal:** full customization without touching a file.

- The window for editing as described in section 5: move, resize, copy, paste, duplicate, delete, undo and redo.
- App picker that lists installed programs with their real icons.
- Shortcut recorder on the PC: a small window that takes the next keys, never a hook that sees all keys. Shortcuts with the Windows key are chosen with buttons, because Windows keeps those for itself.
- Make and change actions: what tap, hold, swipe up and swipe down do on each tile, also on tiles in a folder.
- Icon library, emoji, and image upload (resized, with a size limit).
- **Wallpaper** (asked for by the owner): choose a ready-made one or an own picture, for the deck on the iPad and for the window on the PC, each with its own.
  A page of the deck can have a different one, which fades over when you swipe there.
- Page templates, and import and export. Imported layouts must show which programs they run and ask before enabling them.
- **A Desktop Deck and a Gaming Deck** (asked for by the owner) to start from, with the owner's programs and useful shortcuts.

**You test**
1. Build a page from nothing in the PC's window in under five minutes.
2. Use your own picture on a tile.
3. Export the layout, delete a page, and import it again.
4. Change the wallpaper of the deck, and the one behind the PC's window.
5. Add the Desktop Deck and the Gaming Deck, do the steps in Discord once, and use them for an evening.

**Done when** the owner can build a page without help.

### Phase 4: Media, PC stats and automatic pages

**Goal:** the deck reacts to what the PC is doing.

- **Media:** title, artist, cover, progress, play, pause, skip and seek, using Windows' media session API. Works with Spotify and browsers.
  The owner chose the concept **Card** for it, in three sizes: wide, square and strip. See `web/src/concepts/`.
- **Stats:** CPU, GPU, memory, network, video memory, and the temperature of the GPU and the CPU, as numbers or small graphs. Update only while visible.
  The GPU's load comes from the same numbers as in Task Manager. CPU temperature: see the traps in section 3.
- **Automatic pages:** link pages to programs, and switch when that program comes to the front. Programs are chosen from those that are open, because games are often not in the Start menu.
- After leaving a linked program for one without a page, the deck goes back to where it was.
- Changing the page by hand pauses automatic switching until the active program changes. Add a lock button to stay on a page. It stops only the automatic changes.

**You test**
1. Play music and control it from the iPad.
2. Compare the GPU numbers with Task Manager.
3. Link a page to a game, then switch between the game and desktop.
4. Lock a page and check that it stays.

**Done when** the list passes and rustydeck uses under about 1% CPU while idle.

### Phase 4b: Discord

Added after Phase 3, because the owner asked for it.

**Goal:** see and control the voice call from the deck, with the concept **Strip** in `web/src/concepts/`, also in its small size.
Tapping a face opens a slider for how loud that person is. Strip replaced List before building, because the owner prefers it.

1. **Checked first, with two small tests on the owner's PC**, in servers and in private calls. Discord's local connection works without its approval, and gives everything but one thing: who else streams.
2. Built: the people with their status, mute, deafen and leave, and how loud each person is. A Live label only for the owner, because Discord tells nothing about the others. It isn't guessed.
3. While in no call, a Join button for the last channel of a server. Never for a private call, which could ring. The Mute mic and Deafen tiles stay as they are, because the strip has both.

- The owner registers an application at Discord once. Give exact steps. **rustydeck never asks for its secret**, because the tests worked without it. The keys that Discord gives stay on the PC, locked by Windows, are never logged, and never go to the iPad.
- Never use the owner's own account key, and never change Discord's program. Discord forbids both.

**You test**
1. Join a call in a server, then a private one. The strip shows the right people.
2. Mute and deafen on the iPad, then in Discord. Both always show the same.
3. Make one person quieter. Close Discord and open it again: the strip recovers.

**Done when** the list passes.

### Phase 5: rustymix on the deck

**Goal:** a touch mixer for rustymix. This phase changes **two projects**.

Checked against rustymix 0.6.0:

- Four categories, in this order: Game, Chat, Media, Aux. Each has a volume (0 to 1) and mute.
- The microphone is a fifth slider in rustymix's window, with its own volume, mute and level. It is not a category: no apps go there.
- Also a master volume and mute, per-app volumes, hidden apps, and a ChatMix balance from the wheel or an on-screen slider.
- Settings are in `%APPDATA%\rustymix\config.json`. It is read at startup, so **editing that file while rustymix runs won't work**.
- There is no remote control yet. Live state sits in `Shared` in `src/shared.rs`.
- While rustymix uses the headset's wheel, the wheel alone decides the ChatMix. rustymix's own window only shows it then.
- The wheel and the battery are read only if "Use the SteelSeries ChatMix wheel" is on. The battery comes in steps of 25%.
- In rustymix's window, the four category faders don't follow changes that come from outside the window yet.

**Part A, in rustymix (separate branch and pull request)**
- Add a small local control link: read the current state, receive changes, set a volume, mute or balance, and move an app between categories.
- Only programs on the same PC, run by the same user, may connect. Prefer a Windows named pipe. If you use `127.0.0.1` instead, require a random key stored in rustymix's settings folder.
- Use the same code paths as the window, so that both stay in step. Make the window's four category faders follow changes from outside. Add a setting to turn the link off.
- Don't change existing mixer behaviour. Keep all existing tests passing.

**Part B, in rustydeck**
- Full mixer page: five large faders (the four categories and Mic) with live level meters, mute, master, ChatMix and headset battery. The owner adds it with "Add a page", and it is then a page like any other: it can be renamed, sorted, deleted and linked to a game.
- **The owner sees a mockup and agrees before the screen is built.**
- While the wheel decides, the iPad shows ChatMix but can't change it. Without a battery to show, there is none.
- Drag apps between categories. Single mixer tiles for other pages.
- If rustymix is closed, offer to start it. rustydeck remembers where it is, so rustymix has to have run once beside this rustydeck. If it is too old, or its link is turned off, say so clearly.

**You test**
1. Move a fader on the iPad. rustymix's window follows, and the other way around.
2. Turn the Arctis wheel. The iPad shows it move.
3. Close rustymix. The deck explains what happened and recovers when it opens again.

**Done when** the list passes and the rustymix pull request is ready for the owner to merge.

### Phase 6: Monitor mode

**Goal:** one tap switches the iPad from deck to extra screen. This is the hardest phase, so do it in steps and stop at each check.

1. **Mirror.** Capture an existing screen and send it to Safari. Target: WebRTC with H.264 encoded on the graphics card.
   - **Check:** measure real delay by filming both screens in slow motion. Aim for under 80 ms on good Wi-Fi.
   - Phase 0 showed that Safari plays WebRTC H.264 from the PC at 720p and 30 frames per second. That code was removed in Phase 2. Take it
     back from commit `11ff8d2` (`src/video.rs`, `web/src/video.ts`).
2. **Touch.** Tap, drag, scroll and right-click by holding.
3. **Extra screen.** Use an existing open-source, signed virtual display driver. Look at Virtual Display Driver first, and check its signature, licence and Windows support. **Never write a driver or ask the owner to turn off Windows security.**
   - Match the iPad's shape and resolution. Remove the screen on disconnect, so windows don't get lost.
   - Include a reliable uninstall, and an emergency "remove virtual screen" item in the tray.
4. **Switching.** Deck, Monitor, and **Both**: the screen with a strip of deck tiles beside it.

Before starting, study these open-source projects for ideas, and respect their licences:
- EternalMonitor: https://github.com/sidebandstudio/EternalMonitor
- DualPad, which also uses Safari: https://github.com/habin-dev/dualpad
- Apollo, which is GPL-3.0, so don't copy its code into an MIT project: https://github.com/ClassicOldSong/Apollo

**You test**
1. Mirror the main screen and play a video.
2. Drag a window onto the iPad and use it by touch.
3. Switch between Deck, Monitor and Both.
4. Disconnect suddenly. No windows are lost.

**Fallback:** if the delay or quality isn't good enough, stop and tell the owner. They can use EternalMonitor for the monitor, and rustydeck as the deck. That is an acceptable result.

### Phase 7: Finish and release

**Goal:** something that can be used every day.

- Installer and uninstaller, start with Windows, and update notices.
- First-run guide with pictures. Clear messages for the usual problems: wrong Wi-Fi, firewall, PC asleep.
- Automatic settings backup and restore.
- Review everything in section 4, and try to break pairing and imported layouts.
- Leave it running for 24 hours, and check memory, reconnection and sleep.
- README with screenshots, and a licence.
- Explain that unsigned programs trigger a Windows SmartScreen warning. Don't suggest turning protection off.

**You test:** install on a clean Windows account, use it for a week, and list what annoys you.

**Done when** version 1.0 is published and that list is dealt with.

---

## 7. Ideas for later

- Cable connection, with a USB-C to Ethernet adapter on the iPad. A plain USB-C cable most likely can't work from Safari on a Wi-Fi only iPad. See `docs/DECISIONS.md`
- Playlists, likes and what comes next from Spotify (the concept Library). The owner has Premium. It needs a one-time setup at Spotify
- OBS scenes, and lights through OpenRGB
- Android tablets and phones
- Plugins
- rustyfiles add-on version

---

## 8. Milestones

| After phase | What the owner has |
|---|---|
| 2 | A usable deck |
| 4 | A deck better suited to them than the existing apps |
| 5 | The deck with rustymix |
| 6 | Deck and monitor in one app |
| 7 | Version 1.0 |

Until Phase 6 is done, EternalMonitor can cover the monitor side.

---

## 9. Prompts to paste

**First session**

> Read PLAN.md completely and look at assets/icon/rustydeck-512.png. Then do Phase 0 only. Ask me the setup questions first, and tell me about anything in the plan you would change. I don't code, so give me exact steps when you need me.

**Every new phase** (replace N)

> Read PLAN.md, docs/HANDOFF.md and docs/DECISIONS.md. Then do Phase N only. Flag any change the plan needs before you build. When it's done, give me the test list, write the handoff, and stop.

**When something is broken**

> This doesn't work: [what you did, what you expected, what happened]. Find the cause, fix it, add a test for it, and tell me how to check it.

---

## 10. Status

| Phase | Status | Notes |
|---|---|---|
| 0 Setup and risk checks | **Complete** | Tested on the owner's PC and iPad. Results in `docs/DECISIONS.md` |
| 1 Design prototype | **Complete** | The owner chose Glass. It is recorded in `docs/DESIGN.md` |
| 2 Pairing and deck | **Complete** | Tested by the owner with version 0.4.0. Results are in `docs/DECISIONS.md` |
| 3 Editor | **Complete** | The owner tried 0.5.0 to 0.6.3: “Ok it works great.” Results are in `docs/DECISIONS.md` |
| 4 Media, stats, auto pages | **Complete** | The owner tried 0.7.0, 0.7.2 and 0.7.3: “Ok it works.” Version 0.7.4 makes Settings look better. Results are in `docs/DECISIONS.md` |
| 4b Discord | **Complete** | The owner tried 0.8.0, with the concept Strip: “Everything works.” Results are in `docs/DECISIONS.md` |
| 5 rustymix | In progress | The owner agreed to the changes to the plan on 2027-01-02. The mockup of the mixer waits for their choice. Nothing is built yet |
| 6 Monitor mode | Not started | |
| 7 Release | Not started | |
