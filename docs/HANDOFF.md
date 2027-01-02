# Handoff

**State:** Phase 4b is built, as version 0.7.0, before Phase 4, because the owner asked for it. **It waits for the owner's test.** Until then, it was only tried with a pretend Discord.
Phase 4 hasn't begun.

## What works

An iPad is set up, paired and removed. It uses the deck. Pages are built only on the PC, in one window at `/pc`:

- Add, move, resize, copy, paste and delete tiles; folders and their order; large, normal or small tiles; Undo and Redo; right-click menus and keys.
- What tap, hold, swipe up and swipe down do: open a program from the Start menu with its own icon, a website, a file or a folder; press a shortcut, chosen or
  recorded; type a text; control the PC; or several of these in a row.
- 1,500 icons, emoji and own pictures. A tile filled with its colour or its picture.
- Wallpaper for the deck, for one page, and for the window. Light or dark for both.
- A Desktop Deck and a Gaming Deck with the owner's programs, and six simpler pages to start from. Export to a file, and import with a list of everything it would do.

**The call in Discord**, with the tile “Discord call” (the concept Strip): who is in it, who talks, who is muted; Mute, Deafen, Leave; Join for the last channel of a server; a tap on a face changes how loud somebody is; Live
on the owner while they share the screen. Connected once in Settings, with the Application ID and without a secret.

`docs/DECISIONS.md` says what was checked, where, and **what was never tried**.

## What doesn't

- Music, stats, dials and the mixer are only on the example page. Phases 4 and 5. So is linking a page to a program.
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
| `src/platform/windows/` | `start_menu.rs` lists programs, `ask.rs` has the windows for a shortcut and a file. Also keys, windows, sound, power and the tray icon |
| `src/platform/other.rs` | The pretend PC on Linux. Writes each action to `pretend.log`. `pretend-shortcut` and `pretend-file` hold what the owner would answer |
| `web/src/deck/Main.svelte`, `remote.svelte.ts`, `tools.svelte.ts` | What the iPad opens; the real PC behind the deck, and saving; what the window asks the PC |
| `web/src/deck/App.svelte`, `Pages.svelte`, `Face.svelte`, `deck.svelte.ts` | The deck on the iPad; its pages and what is on a tile, which the window uses too; what the deck holds and how it changes. It works with anything that is a `Pc` |
| `web/src/deck/Voice.svelte`, `voice.ts` | The strip in all its sizes, and its words |
| `web/src/pc/Window.svelte`, `Canvas.svelte`, `pc.css` | The window on the PC; the iPad in the middle; its look |
| `web/src/pc/desk.svelte.ts`, `computer.svelte.ts` | What menus and keys do, and which dialog is open; paired iPads, codes and problems |
| `web/src/pc/TilePanel.svelte`, `PagePanel.svelte`, `Settings.svelte`, `DiscordSettings.svelte`, `Ipads.svelte`, `Palette.svelte` | The right column; the two other views; “Add a tile” |
| `web/src/pc/Dialogs.svelte`, `DeedDialog.svelte`, `DeedForm.svelte`, and `web/src/deck/actions.ts` | All dialogs; choosing what a tile does, and the words for it |
| `web/src/pc/templates.ts`, `transfer.ts` | The ready-made pages, and how they find the owner's programs; export and import |
| `web/src/pages/` | The page about the certificate |
| `web/src/example/` | The pretend PC with music, stats and the mixer. Phases 4 and 5 move these parts into the deck |
| `web/e2e/discord.ts` | A pretend Discord, which behaves as the real one did on the owner's PC. On Windows it uses the real pipe, `discord-ipc-0`, so quit Discord before running the tests there |
| `web/e2e/pairing.ts`, `deck.ts`, `editor.ts`, `voice.ts`, `example.ts` | Use the real program in a real browser. Pictures land in `web/test-results`. Look at them: they show what no check notices |

`.github/workflows/build.yml` runs on pull requests, and by hand for any branch. Its artifact `rustydeck` is the program for the owner to try.
`release.yml` is started by hand.

## Good to know

- A new kind of tile or action has to be added on both sides: `deck.rs` or `actions.rs`, and `deck.svelte.ts` or `actions.ts`. The PC refuses anything it doesn't
  know. `explain` in `actions.ts` must show everything a new action does, because the owner decides about imports with it.
- **An action never changes.** Something else to do is a new action with a new ID. Undo depends on that.
- A change to the saved files needs a new version number, and code that brings old files along, as `deck.rs` does for versions 1 and 2. Exported files have the same number.
- Everything in `edit.rs` answers only the PC itself, on `http`. Nothing of it is on `https`. Keep new routes there.
- Names of programs, texts and shortcuts never go into the log.
- Names of people, channels and servers never go into the log either, nor Discord's own words, because they could hold some.
- **Keep the connection with Discord open.** When it ends, Discord takes back what rustydeck changed, such as being muted. So new keys are fetched without connecting again.
- `RUSTYDECK_PRETEND_DISCORD` is a port on this PC, for the tests. It can't be any other address, so that the keys never go anywhere else.
- A slider inside something that scrolls needs `touch-action: none`, or the browser takes the finger away from it.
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

1. **The owner tests 0.7.0** with the list they got, which is also below. The program is at
   https://github.com/AymericHebert/rustydeck/actions/runs/53245588357/artifacts/18443659562 until 2027-04-02. Write the result into `docs/DECISIONS.md` and `PLAN.md`. Fix what doesn't work, with a test for it.
2. **Then Phase 4**, when the owner asks. The music widget is the concept **Card**, in `web/src/concepts/`. The tiles for music and stats are already designed, on the example page.
   - `npx vite build -c vite.concepts.ts --outDir <folder>` in `web` makes one file to look at. Take the folder, `concepts.html` and `vite.concepts.ts` away once Card is built.
3. Ideas that were only offered: a hold of its own length for each tile; the window without an address bar, through Edge's app mode.

Discord's documentation is on GitHub, in `discord/discord-api-docs`, because `docs.discord.com` is blocked by the network here. The code of the two tests is in commits `10a71f1` and `274c964`.

### The owner's test list for 0.7.0

1. Connect Discord in Settings. Discord asks once, and Settings then says “Connected”.
2. Join a call in a server, then a private one. The strip shows the right people, and a green ring around who talks.
3. Mute and deafen on the iPad, then in Discord. Both always show the same.
4. Tap a face, and make that person quieter.
5. Share the screen: Live stands on the owner, and goes away again.
6. Leave, and Join goes back to the last channel of a server. After a private call, Join must not call that person.
7. Close Discord and open it again, and then rustydeck. The strip comes back without another question.
8. Mute with the strip, and quit rustydeck. Is the owner still muted in Discord? This only asks what Discord does.
