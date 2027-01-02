# Handoff

**State:** Phase 4b has begun, before Phase 4, because the owner asked for it. Only its step 1 exists. The first test went well.
**A second one, about who streams, waits for the owner's result.** The owner asked for it before anything is built.
rustydeck itself is unchanged since 0.6.3, with which the owner completed Phase 3.

## What works

An iPad is set up, paired and removed. It uses the deck. Pages are built only on the PC, in one window at `/pc`:

- Add, move, resize, copy, paste and delete tiles; folders and their order; large, normal or small tiles; Undo and Redo; right-click menus and keys.
- What tap, hold, swipe up and swipe down do: open a program from the Start menu with its own icon, a website, a file or a folder; press a shortcut, chosen or
  recorded; type a text; control the PC; or several of these in a row.
- 1,500 icons, emoji and own pictures. A tile filled with its colour or its picture.
- Wallpaper for the deck, for one page, and for the window. Light or dark for both.
- A Desktop Deck and a Gaming Deck with the owner's programs, and six simpler pages to start from. Export to a file, and import with a list of everything it would do.

`docs/DECISIONS.md` says what was checked, where, and **what was never tried**.

## What doesn't

- Music, stats, dials and the mixer are only on the example page. Phases 4 and 5. So is linking a page to a program.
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
| `src/platform/windows/` | `start_menu.rs` lists programs, `ask.rs` has the windows for a shortcut and a file. Also keys, windows, sound, power and the tray icon |
| `src/platform/other.rs` | The pretend PC on Linux. Writes each action to `pretend.log`. `pretend-shortcut` and `pretend-file` hold what the owner would answer |
| `web/src/deck/Main.svelte`, `remote.svelte.ts`, `tools.svelte.ts` | What the iPad opens; the real PC behind the deck, and saving; what the window asks the PC |
| `web/src/deck/App.svelte`, `Pages.svelte`, `Face.svelte`, `deck.svelte.ts` | The deck on the iPad; its pages and what is on a tile, which the window uses too; what the deck holds and how it changes. It works with anything that is a `Pc` |
| `web/src/pc/Window.svelte`, `Canvas.svelte`, `pc.css` | The window on the PC; the iPad in the middle; its look |
| `web/src/pc/desk.svelte.ts`, `computer.svelte.ts` | What menus and keys do, and which dialog is open; paired iPads, codes and problems |
| `web/src/pc/TilePanel.svelte`, `PagePanel.svelte`, `Settings.svelte`, `Ipads.svelte`, `Palette.svelte` | The right column; the two other views; “Add a tile” |
| `web/src/pc/Dialogs.svelte`, `DeedDialog.svelte`, `DeedForm.svelte`, and `web/src/deck/actions.ts` | All dialogs; choosing what a tile does, and the words for it |
| `web/src/pc/templates.ts`, `transfer.ts` | The ready-made pages, and how they find the owner's programs; export and import |
| `web/src/pages/` | The page about the certificate |
| `web/src/example/` | The pretend PC with music, stats and the mixer. Phases 4 and 5 move these parts into the deck |
| `web/e2e/pairing.ts`, `deck.ts`, `editor.ts`, `example.ts` | Use the real program in a real browser. Pictures land in `web/test-results`. Look at them: they show what no check notices |

`.github/workflows/build.yml` runs on pull requests, and by hand for any branch. Its artifact `rustydeck` is the program for the owner to try.
`release.yml` is started by hand.

## Good to know

- A new kind of tile or action has to be added on both sides: `deck.rs` or `actions.rs`, and `deck.svelte.ts` or `actions.ts`. The PC refuses anything it doesn't
  know. `explain` in `actions.ts` must show everything a new action does, because the owner decides about imports with it.
- **An action never changes.** Something else to do is a new action with a new ID. Undo depends on that.
- A change to the saved files needs a new version number, and code that brings old files along, as `deck.rs` does for version 1. Exported files have the same number.
- Everything in `edit.rs` answers only the PC itself, on `http`. Nothing of it is on `https`. Keep new routes there.
- Names of programs, texts and shortcuts never go into the log.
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
- Ask questions with a form. Give exact steps. The owner doesn't code.

## Exact next step

1. **Phase 4b:** the owner runs `rustydeck-discord-test.exe` (0.2.0) and sends back `rustydeck-streaming-test.txt`. Tell them what it means, and write it into `docs/DECISIONS.md`.
   The program is at https://github.com/AymericHebert/rustydeck/actions/runs/53241633241/artifacts/18443340246 until 2027-04-02. It was tried only with a pretend Discord, on GitHub's Windows.
   Get a yes to the proposals there. **Only then build** the strip, for what both reports show to work. The first test's code is in commit `10a71f1`, with how to mute, change how loud somebody is, and leave.
   - The test is in `discord-test/`, a program of its own. `.github/workflows/discord-test.yml` builds it on every push that changes it. `link.rs` is the connection, and `tests.rs` has a
     pretend Discord. Both can move into rustydeck. Take the folder, the workflow and its line in `.gitignore` away afterwards.
   - Phase 4 comes after that, when the owner asks. The tiles for music and stats are already designed, on the example page.
2. The owner chose the widgets: **Card** for music, in Phase 4, and **Strip** for Discord, in Phase 4b, where tapping a face opens a slider for that person. Both are in `PLAN.md` and `docs/DECISIONS.md`.
   - The concepts are in `web/src/concepts/`. They are not part of the program. `npx vite build -c vite.concepts.ts --outDir <folder>` in `web` makes one file to look at. Take the folder,
     `concepts.html` and `vite.concepts.ts` away once both widgets are built.
   - What Discord's documentation says is in `docs/DECISIONS.md`. `docs.discord.com` is blocked by the network here, but the same text is on GitHub, in `discord/discord-api-docs`.
3. Ideas that were only offered: a hold of its own length for each tile; the window without an address bar, through Edge's app mode.
