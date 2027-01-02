# Handoff

**State:** Phases 0 to 4 and 4b are complete. Phase 5 is built and **waits for the owner's test**: rustydeck 0.9.0 and rustymix 0.7.0.
`main` has 0.8.0. 0.9.0 is on the branch `claude/vigilant-cray-av8j53`, without a pull request, because the owner hasn't asked for one. rustymix 0.7.0 is on its branch `claude/rustydeck-link`. Its pull request isn't open yet. Only the owner merges it.

## What works

New in Phase 5, **not yet tried by the owner**:

- **The mixer of rustymix** as a page to add: five faders with live levels, mutes, Master, ChatMix, the headset's battery, and apps to drag between the categories.
- **Tiles with one volume** of rustymix, for any page.
- What helps, while rustymix is closed, too old, too new, or has its switch off. It can be started from the iPad.

New in Phase 4:

- **Music**, the concept Card, in every size of tile. Play, pause, next, previous and seek, through Windows, also while the PC is locked.
- **PC stats** in four designs, with one to eight numbers on a tile: CPU, GPU, both temperatures, memory, GPU memory, download and upload. The CPU temperature comes from Argus or LibreHardwareMonitor.
  A warm temperature turns orange and a hot one red, from the degrees in Settings. Fifteen colours for every tile.
- **Pages that come up by themselves** with a program, and go away again. A lock in the dock.

Since before: an iPad is set up, paired and removed. It uses the deck. Pages are built only on the PC, in one window at `/pc`:

- Add, move, resize, copy, paste and delete tiles; folders and their order; large, normal or small tiles; Undo and Redo; right-click menus and keys.
- What tap, hold, swipe up and swipe down do: open a program from the Start menu with its own icon, a website, a file or a folder; press a shortcut, chosen or
  recorded; type a text; control the PC; or several of these in a row.
- 1,500 icons, emoji and own pictures. A tile filled with its colour or its picture.
- Wallpaper for the deck, for one page, and for the window. Light or dark for both.
- A Desktop Deck and a Gaming Deck with the owner's programs, and seven simpler pages to start from. Export to a file, and import with a list of everything it would do.

**The call in Discord**, with the tile “Discord call” (the concept Strip): who is in it, who talks, who is muted; Mute, Deafen, Leave; Join for the last channel of a server; a tap on a face changes how loud somebody is; Live
on the owner while they share the screen. Connected once in Settings, with the Application ID and without a secret.

`docs/DECISIONS.md` says what was checked, where, and **what was never tried**.

## What doesn't

- Dials are only on the example page.
- An app's own volume and hiding an app stay in rustymix's window.
- The CPU temperature works on the owner's PC. If it goes missing, ask for `rustydeck.log`: it names the tools and fields that Argus has.
- A program that runs as administrator may hide its file name from rustydeck. Its page then can't come up.
- rustydeck doesn't start with Windows. Phase 7. After a restart, the owner has to open it.
- A running macro can't be stopped. The longest wait in a macro is a minute per step.
- Two windows at once: the last change wins, for the whole deck.
- The tiles Mute mic and Deafen of the Gaming Deck can't show whether the microphone is off. The owner keeps them. The strip shows it.
- Nothing tells who else streams in Discord.
- A tile can't be dropped onto a much larger one if that has nowhere to go. It springs back without saying why.
- A tile can't be dragged into a folder or to another page. A right click and “Move into …” does the first, Ctrl+X and Ctrl+V the second.

## Where things are

| Path | What |
|---|---|
| `src/server.rs` | The two ports: what plain `http` and `https` answer, and `guard`, which checks every request |
| `src/live.rs` | The connection with an iPad or the PC's window: key first, then news and actions |
| `src/edit.rs`, `pictures.rs` | What only the editor needs: pictures, programs, questions on the PC's screen, checking and importing |
| `src/pairing.rs` | Codes and paired iPads |
| `src/deck.rs`, `starter.rs`, `store.rs` | The saved deck and its checks; the starter pages; reading and writing files |
| `src/discord/` | `mod.rs` keeps the connection, signs in and does what the iPad wishes; `call.rs` is who is in the call; `link.rs` is Discord's pipe; `web.rs` is what goes to discord.com |
| `src/actions.rs`, `keys.rs` | The kinds of action; shortcuts as text |
| `src/mixer.rs`, `src/platform/windows/rustymix.rs` | The connection with rustymix: what it says, what an iPad wishes, where it is and how it starts; then finding its pipe and checking whose it is. In rustymix, the other side is `src/link.rs` |
| `src/watching.rs`, `stats.rs`, `media.rs`, `front.rs` | What the pages in view want to know; then the three threads that find it out: stats, music, and the program in front |
| `src/temperature.rs`, `src/temperature/` | The processor's temperature: Argus first, LibreHardwareMonitor second |
| `src/platform/windows/` | `start_menu.rs` lists programs, `ask.rs` has the windows for a shortcut and a file. Also keys, windows, sound, power and the tray icon |
| `src/platform/other.rs` | The pretend PC on Linux. Writes each action to `pretend.log`. `pretend-shortcut` and `pretend-file` hold what the owner would answer, `pretend-front` the program in front. `pretend-rustymix` is a socket instead of rustymix's pipe; the real rustymix has one too on Linux, `link` beside its `config.json`. `pretend-silence` stops the music, and `pretend-programs/Argus.exe` can be a script |
| `web/src/deck/Main.svelte`, `remote.svelte.ts`, `tools.svelte.ts` | What the iPad opens; the real PC behind the deck, and saving; what the window asks the PC |
| `web/src/deck/App.svelte`, `Pages.svelte`, `Face.svelte`, `deck.svelte.ts` | The deck on the iPad; its pages and what is on a tile, which the window uses too; what the deck holds and how it changes. It works with anything that is a `Pc` |
| `web/src/deck/Voice.svelte`, `voice.ts` | The strip in all its sizes, and its words |
| `web/src/deck/Music.svelte`, `player.svelte.ts`, `cover.ts` | The Card; the song between the PC's news; cutting Spotify's frame off |
| `web/src/deck/Mixer.svelte`, `Closed.svelte`, `mixer.svelte.ts` | The mixer page; what stands there without a mixer; the volumes between the finger and rustymix's news |
| `web/src/deck/Stat.svelte`, `gauges.ts`, `stats.svelte.ts` | A stat; the table of all stats and how numbers look; the last minute |
| `web/src/deck/follow.ts` | When the page changes by itself. Small, without anything else, and tested |
| `web/src/pc/Window.svelte`, `Canvas.svelte`, `pc.css` | The window on the PC; the iPad in the middle; its look |
| `web/src/pc/desk.svelte.ts`, `computer.svelte.ts` | What menus and keys do, and which dialog is open; paired iPads, codes and problems |
| `web/src/pc/TilePanel.svelte`, `PagePanel.svelte`, `Settings.svelte`, `DiscordSettings.svelte`, `Ipads.svelte`, `Palette.svelte` | The right column; the two other views; “Add a tile” |
| `web/src/pc/Dialogs.svelte`, `DeedDialog.svelte`, `DeedForm.svelte`, `LinkDialog.svelte`, and `web/src/deck/actions.ts` | All dialogs; choosing what a tile does, and the words for it |
| `web/src/pc/templates.ts`, `transfer.ts` | The ready-made pages, and how they find the owner's programs; export and import |
| `web/src/pages/` | The page about the certificate |
| `web/src/example/` | The pretend PC, with a dial, which the deck doesn't have yet. Everything else uses the real tiles and the real mixer |
| `web/e2e/discord.ts` | A pretend Discord, which behaves as the real one did on the owner's PC. On Windows it uses the real pipe, `discord-ipc-0`, so quit Discord before running the tests there |
| `web/e2e/rustymix.ts`, `mixer.ts` | A pretend rustymix, and everything about the mixer. On Windows it uses the real pipe, so quit rustymix before running the tests there |
| `web/e2e/pairing.ts`, `deck.ts`, `editor.ts`, `live.ts`, `stats.ts`, `voice.ts`, `example.ts` | Use the real program in a real browser. Pictures land in `web/test-results`. Look at them: they show what no check notices |

`.github/workflows/build.yml` runs on pull requests, and by hand for any branch. Its artifact `rustydeck` is the program for the owner to try.
`release.yml` is started by hand.

## Good to know

- A new kind of tile or action has to be added on both sides: `deck.rs` or `actions.rs`, and `deck.svelte.ts` or `actions.ts`. The PC refuses anything it doesn't
  know. `explain` in `actions.ts` must show everything a new action does, because the owner decides about imports with it.
- **An action never changes.** Something else to do is a new action with a new ID. Undo depends on that.
- A change to the saved files needs a new version number, and code that brings old files along, as `deck.rs` does for versions 1 to 5. Exported files have the same number.
- Everything in `edit.rs` answers only the PC itself, on `http`. Nothing of it is on `https`. Keep new routes there.
- Names of programs, texts, shortcuts and songs never go into the log.
- **Names of apps from rustymix go only to paired iPads that show a mixer.** `live.rs` decides that, and `e2e/mixer.ts` checks it.
- rustymix and rustydeck agree on a number, `link`, now 1. Raise it in both only if an older one would misunderstand. rustydeck then says which of the two is too old.
- Names of people, channels and servers never go into the log either, nor Discord's own words, because they could hold some.
- **Keep the connection with Discord open.** When it ends, Discord takes back what rustydeck changed, such as being muted. So new keys are fetched without connecting again.
- `RUSTYDECK_PRETEND_DISCORD` is a port on this PC, for the tests. It can't be any other address, so that the keys never go anywhere else.
- A slider inside something that scrolls needs `touch-action: none`, or the browser takes the finger away from it.
- Names in the style sheets of the deck and of the window meet, because the window draws the iPad. Don't use the same name for two things.
- The tests in `web/src` need Svelte for browsers, or its effects never run. `test-environment.ts` and `vite.config.ts` see to that.
- The iPad's address stays `https://pc-name.local:47801/`, with the key after `#`.
- From Linux, Windows code can be checked with `cargo clippy --target x86_64-pc-windows-gnu` (needs `gcc-mingw-w64-x86-64`), and its tests run in Wine
  (started with `env -i`, and no Notepad left open). Wine has no Start menu, so the list of programs is then empty.
- The test for the volume needs a sound device. GitHub's PC has none, and Wine can't change the volume, so the test then skips itself and still counts as passed.
- **The owner's browser is Zen, which is Firefox inside.** The tests use Chromium and Edge. Firefox can't be downloaded from Mozilla here, but conda-forge has it, and
  `puppeteer-core` can drive it. Firefox has no drag and drop of its own for buttons, so pages are sorted with pointer events.
- After a touch, browsers also send a click to whatever is there by then. `touch.ts` stops that, or a folder closes as soon as it opens.
- The security rules of the pages forbid `style` attributes. Use Svelte's `style:`.
- `font-stretch` with a percentage must not stand in the same CSS rule as `font`. The build merges them into something browsers refuse.
- Raise the version in `Cargo.toml` and `rustydeck.rc` for every build the owner tries. The window shows it, at the top left.
- The owner replaces `rustydeck.exe` in the same folder each time, so that Windows keeps its firewall permission.
- The owner has the certificate installed, and a Home Screen icon for `https`.
- **Look at changes to the deck in Safari's engine too**, above all at pictures in a grid. `apt install webkit2gtk-driver xvfb` brings `WebKitWebDriver`, which can open a page and take a picture of it.
- Ask questions with a form. Give exact steps. The owner doesn't code.

- **`main` is not always the newest.** Look at every branch for a higher version in `Cargo.toml` before building.

## Exact next step

1. **The owner tests Phase 5** with both new programs. Their list: a fader both ways; the headset's wheel; moving an app; closing rustymix; starting it from the iPad; locking the PC. Fix what fails, and raise the version for each build.
2. When it works: write it into `docs/DECISIONS.md`, set the phase to complete in `PLAN.md`, and ask whether to open the pull request for rustydeck. The owner merges the one in rustymix.
3. **Phase 6, monitor mode**, when the owner asks. It is the hardest one, in steps, with a stop after each.
4. Never confirmed by the owner: whether Settings looks right since 0.7.4 in a small window, the GPU numbers beside Task Manager, and a game in full screen. The iPad's Home Screen app leaves about 33 points black at the bottom. That was
   offered to them, not asked for.
5. Ideas that were only offered: a hold of its own length for each tile; the window without an address bar, through Edge's app mode.

The downloads are the artifacts of GitHub's builds: `rustydeck` of [this run](https://github.com/AymericHebert/rustydeck/actions/runs/53314463432), not finished when this was written, and `rustymix-x64` of [this run](https://github.com/AymericHebert/rustymix/actions/runs/53312960344).
Discord's documentation is on GitHub, in `discord/discord-api-docs`, because `docs.discord.com` is blocked by the network here. The code of the two tests is in commits `10a71f1` and `274c964`.

Prompt for the next phase:

> Look at all branches for the newest version first. Then read PLAN.md, docs/HANDOFF.md, docs/DECISIONS.md and docs/DESIGN.md. Then do Phase 6 only: monitor mode, step 1 first. Flag any change the plan needs before you build. I don't code, so give me exact steps. When it's done, give me the download links and the test list, write the handoff, and stop.
