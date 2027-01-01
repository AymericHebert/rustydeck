# Handoff

**State:** Phase 3 is built, as version 0.5.0. It waits for the owner's test. Phase 4 has not started.

## What works

An iPad is set up, paired and removed. Pages can be built from nothing, on the iPad after the PC allows it, and in the PC's browser at any time:

- Add, move, resize, copy and delete tiles; folders and their order; large, normal or small tiles; Undo.
- What tap, hold, swipe up and swipe down do: open a program from the Start menu with its own icon, a website, a file or a folder; press a shortcut, chosen or
  recorded on the PC; type a text; control the PC; or several of these in a row.
- 1,500 icons, emoji and own pictures. A tile filled with its colour or its picture.
- Wallpaper for the deck, for one page, and for the page on the PC.
- Six pages to start from. Export to a file, and import with a list of everything it would do.

`docs/DECISIONS.md` says what was checked, where, and **what was never tried**.

## What doesn't

- Music, stats, dials and the mixer are only on the example page. Phases 4 and 5. So is linking a page to a program.
- rustydeck doesn't start with Windows. Phase 7. After a restart, the owner has to open it.
- A running macro can't be stopped. The longest wait in a macro is a minute per step.
- Two editors at once: the last change wins, for the whole deck. The editor that stays open doesn't show the other one's changes until it is closed.
- A tile can't be dropped onto a much larger one if that has nowhere to go. It springs back without saying why.
- A tile can't be dragged into a folder or to another page. “Move into …” in its panel does the first. For the second, copy the whole page or add it again.

## Where things are

| Path | What |
|---|---|
| `src/server.rs` | The two ports: what plain `http` and `https` answer, and `guard`, which checks every request |
| `src/live.rs` | The connection with an iPad or the PC's editor: key first, then news and actions |
| `src/edit.rs`, `pictures.rs` | What only the editor needs: pictures, programs, questions on the PC's screen, checking and importing |
| `src/pairing.rs` | Codes, paired iPads, permission to edit |
| `src/deck.rs`, `starter.rs`, `store.rs` | The saved deck and its checks; the starter pages; reading and writing files |
| `src/actions.rs`, `keys.rs` | The kinds of action; shortcuts as text |
| `src/platform/windows/` | `start_menu.rs` lists programs, `ask.rs` has the windows for a shortcut and a file. Also keys, windows, sound, power and the tray icon |
| `src/platform/other.rs` | The pretend PC on Linux. Writes each action to `pretend.log`. `pretend-shortcut` and `pretend-file` hold what the owner would answer |
| `web/src/deck/Main.svelte`, `remote.svelte.ts`, `tools.svelte.ts` | What the iPad opens; the real PC behind the deck, and saving; what the editor asks the PC |
| `web/src/deck/App.svelte`, `Pages.svelte`, `deck.svelte.ts` | The deck itself. It works with anything that is a `Pc` |
| `web/src/deck/Editor.svelte`, `PagePanel.svelte`, `DeckPanel.svelte` | The three panels |
| `web/src/deck/AddTile.svelte`, `DeedDialog.svelte`, `DeedForm.svelte`, `actions.ts` | Choosing what a tile does, and the words for it |
| `web/src/deck/wallpapers.ts`, `templates.ts`, `transfer.ts` | The ready-made wallpapers; the ready-made pages; export and import |
| `web/src/pages/` | The PC page, the PC's editor, and the page about the certificate |
| `web/src/example/` | The pretend PC with music, stats and the mixer. Phases 4 and 5 move these parts into the deck |
| `web/e2e/pairing.ts`, `deck.ts`, `editor.ts`, `example.ts` | Use the real program in a real browser. Pictures land in `web/test-results`. Look at them: they show what no check notices |

`.github/workflows/build.yml` runs on pull requests, and by hand for any branch. Its artifact `rustydeck` is the program for the owner to try.
`release.yml` is started by hand.

## Good to know

- A new kind of tile or action has to be added on both sides: `deck.rs` or `actions.rs`, and `deck.svelte.ts` or `actions.ts`. The PC refuses anything it doesn't
  know. `explain` in `actions.ts` must show everything a new action does, because the owner decides about imports with it.
- **An action never changes.** Something else to do is a new action with a new ID. Undo depends on that.
- A change to the saved files needs a new version number, and code that brings old files along, as `deck.rs` does for version 1. Exported files have the same number.
- Everything in `edit.rs` is behind `only_while_editing` on `https`, and open only to the PC itself on `http`. Keep new routes there.
- Names of programs, texts and shortcuts never go into the log.
- The iPad's address stays `https://pc-name.local:47801/`, with the key after `#`.
- From Linux, Windows code can be checked with `cargo clippy --target x86_64-pc-windows-gnu` (needs `gcc-mingw-w64-x86-64`), and its tests run in Wine
  (started with `env -i`, and no Notepad left open). Wine has no Start menu, so the list of programs is then empty.
- The test for the volume needs a sound device. GitHub's PC has none, and Wine can't change the volume, so the test then skips itself and still counts as passed.
- After a touch, browsers also send a click to whatever is there by then. `touch.ts` stops that, or a folder closes as soon as it opens.
- The security rules of the pages forbid `style` attributes. Use Svelte's `style:`.
- `font-stretch` with a percentage must not stand in the same CSS rule as `font`. The build merges them into something browsers refuse.
- Raise the version in `Cargo.toml` and `rustydeck.rc` for every build the owner tries. The PC page shows it.
- The owner replaces `rustydeck.exe` in the same folder each time, so that Windows keeps its firewall permission.
- The owner has the certificate installed, and a Home Screen icon for `https`.
- Ask questions with a form. Give exact steps. The owner doesn't code.

## Exact next step

1. The owner tries version 0.5.0, from [this run](https://github.com/AymericHebert/rustydeck/actions/runs/53157290122), with the list “You test” of Phase 3 in `PLAN.md`.
2. Fix what they find. Write the results into `docs/DECISIONS.md`, and set Phase 3 to complete in `PLAN.md`.
3. Start Phase 4 when the owner asks. Flag plan changes first. The tiles for music and stats are already designed, on the example page.
