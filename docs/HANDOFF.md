# Handoff

**State:** Phase 4 works for the owner in version 0.7.0. Version 0.7.1 corrects the cover and has more colours, and they haven't tried it yet. They asked for another stat widget and are choosing from four designs. Phase 4b has not started.

## What works

New in Phase 4:

- **Music**, the concept Card, in every size of tile. Play, pause, next, previous and seek, through Windows, also while the PC is locked.
- **PC stats**: CPU, memory, GPU, video memory, download, upload, GPU temperature, and CPU temperature from Argus or LibreHardwareMonitor. With the last minute, or only the number.
- **Pages that come up by themselves** with a program, and go away again. A lock in the dock.

Since before: an iPad is set up, paired and removed. It uses the deck. Pages are built only on the PC, in one window at `/pc`:

- Add, move, resize, copy, paste and delete tiles; folders and their order; large, normal or small tiles; Undo and Redo; right-click menus and keys.
- What tap, hold, swipe up and swipe down do: open a program from the Start menu with its own icon, a website, a file or a folder; press a shortcut, chosen or
  recorded; type a text; control the PC; or several of these in a row.
- 1,500 icons, emoji and own pictures. A tile filled with its colour or its picture.
- Wallpaper for the deck, for one page, and for the window. Light or dark for both.
- A Desktop Deck and a Gaming Deck with the owner's programs, and seven simpler pages to start from. Export to a file, and import with a list of everything it would do.

`docs/DECISIONS.md` says what was checked, where, and **what was never tried**.

## What doesn't

- Dials and the mixer are only on the example page. Phase 5.
- **Nobody has seen a real answer of Argus.** If the CPU temperature is missing, ask the owner for `rustydeck.log`: it names the tools and fields that Argus has.
- A program that runs as administrator may hide its file name from rustydeck. Its page then can't come up.
- rustydeck doesn't start with Windows. Phase 7. After a restart, the owner has to open it.
- A running macro can't be stopped. The longest wait in a macro is a minute per step.
- Two windows at once: the last change wins, for the whole deck.
- The Discord tiles can't show whether the microphone is off.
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
| `src/actions.rs`, `keys.rs` | The kinds of action; shortcuts as text |
| `src/watching.rs`, `stats.rs`, `media.rs`, `front.rs` | What the pages in view want to know; then the three threads that find it out: stats, music, and the program in front |
| `src/temperature.rs`, `src/temperature/` | The processor's temperature: Argus first, LibreHardwareMonitor second |
| `src/platform/windows/` | `start_menu.rs` lists programs, `ask.rs` has the windows for a shortcut and a file. Also keys, windows, sound, power and the tray icon |
| `src/platform/other.rs` | The pretend PC on Linux. Writes each action to `pretend.log`. `pretend-shortcut` and `pretend-file` hold what the owner would answer, `pretend-front` the program in front. `pretend-silence` stops the music, and `pretend-programs/Argus.exe` can be a script |
| `web/src/deck/Main.svelte`, `remote.svelte.ts`, `tools.svelte.ts` | What the iPad opens; the real PC behind the deck, and saving; what the window asks the PC |
| `web/src/deck/App.svelte`, `Pages.svelte`, `Face.svelte`, `deck.svelte.ts` | The deck on the iPad; its pages and what is on a tile, which the window uses too; what the deck holds and how it changes. It works with anything that is a `Pc` |
| `web/src/deck/Music.svelte`, `player.svelte.ts`, `cover.ts` | The Card; the song between the PC's news; cutting Spotify's frame off |
| `web/src/deck/Stat.svelte`, `gauges.ts`, `stats.svelte.ts` | A stat; the table of all stats and how numbers look; the last minute |
| `web/src/deck/follow.ts` | When the page changes by itself. Small, without anything else, and tested |
| `web/src/pc/Window.svelte`, `Canvas.svelte`, `pc.css` | The window on the PC; the iPad in the middle; its look |
| `web/src/pc/desk.svelte.ts`, `computer.svelte.ts` | What menus and keys do, and which dialog is open; paired iPads, codes and problems |
| `web/src/pc/TilePanel.svelte`, `PagePanel.svelte`, `Settings.svelte`, `Ipads.svelte`, `Palette.svelte` | The right column; the two other views; “Add a tile” |
| `web/src/pc/Dialogs.svelte`, `DeedDialog.svelte`, `DeedForm.svelte`, `LinkDialog.svelte`, and `web/src/deck/actions.ts` | All dialogs; choosing what a tile does, and the words for it |
| `web/src/pc/templates.ts`, `transfer.ts` | The ready-made pages, and how they find the owner's programs; export and import |
| `web/src/pages/` | The page about the certificate |
| `web/src/example/` | The pretend PC with the mixer and a dial. Phase 5 moves these into the deck. Its music and stats use the real tiles already |
| `web/e2e/pairing.ts`, `deck.ts`, `editor.ts`, `live.ts`, `example.ts` | Use the real program in a real browser. Pictures land in `web/test-results`. Look at them: they show what no check notices |

`.github/workflows/build.yml` runs on pull requests, and by hand for any branch. Its artifact `rustydeck` is the program for the owner to try.
`release.yml` is started by hand.

## Good to know

- A new kind of tile or action has to be added on both sides: `deck.rs` or `actions.rs`, and `deck.svelte.ts` or `actions.ts`. The PC refuses anything it doesn't
  know. `explain` in `actions.ts` must show everything a new action does, because the owner decides about imports with it.
- **An action never changes.** Something else to do is a new action with a new ID. Undo depends on that.
- A change to the saved files needs a new version number, and code that brings old files along, as `deck.rs` does for versions 1 and 2. Exported files have the same number.
- Everything in `edit.rs` answers only the PC itself, on `http`. Nothing of it is on `https`. Keep new routes there.
- Names of programs, texts, shortcuts and songs never go into the log.
- Names in the style sheets of the deck and of the window meet, because the window draws the iPad. Don't use the same name for two things.
- The tests in `web/src` need Svelte for browsers, or its effects never run. `test-environment.ts` and `vite.config.ts` see to that.
- In the cloud container, `pairing.ts` can't finish: its browser sends the PC's `.local` name to a proxy. It is the same with older versions. GitHub's Windows PC runs it.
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

## Exact next step

1. **The stat widget.** The owner chooses from Duo, Rings, Bars and Lines: https://claude.ai/artifact/J3RcBRSBtTFq38WMNiA8PE (`CONCEPT=stats npx vite build -c vite.concepts.ts --outDir <folder>`
   in `web` makes the same page). Then build the chosen one in `Stat.svelte`, with the readings it needs in `src/` and the choices in `pc/TilePanel.svelte`. Tiles of 0.7.1 must come along.
   Take `stats.html` and the files for it in `web/src/concepts/` (`stats*.ts`, `machine.svelte.ts`, `Machine.svelte`, `Options.svelte`) away after that.
   Still not confirmed by the owner: the CPU temperature from Argus, the GPU numbers beside Task Manager, and a game in full screen.
2. Start **Phase 4b, Discord**, only when the owner asks. It starts with a small test on their PC, before building anything. Flag plan changes first.
   - The concept **List** is in `web/src/concepts/`. The concepts are not part of the program. `npx vite build -c vite.concepts.ts --outDir <folder>` in `web` makes one file to look at.
     Take the folder, `concepts.html` and `vite.concepts.ts` away once the Discord widget is built.
   - Found so far, from search results only, because `docs.discord.com` was blocked by the network here: Discord's local connection (RPC) has the voice channel, its
     people, who talks, and mute and deafen. It may need Discord's approval. No source says that it shows who streams. Read the official page first.
3. Ideas that were only offered: a hold of its own length for each tile; the window without an address bar, through Edge's app mode.

Prompt for the next phase:

> Read PLAN.md, docs/HANDOFF.md, docs/DECISIONS.md and docs/DESIGN.md. Then do Phase 4b only: Discord. Start with the small test on my PC, and tell me the result before you build more. For the widget, build the concept "List" that I chose. It is in web/src/concepts/. Flag any change the plan needs before you build. I don't code, so give me exact steps. When it's done, give me the download link and the test list, write the handoff, and stop.
