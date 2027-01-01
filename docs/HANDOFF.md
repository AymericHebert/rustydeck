# Handoff

**State:** Phase 2 is complete. The owner tested version 0.4.0 and everything worked. Version 0.4.1 only adds that a folder closes after an action in it worked.
Phase 3 has not started.

## What works

An iPad is set up, paired and removed. Its deck has two starter pages that open programs, folders and websites, press shortcuts, run a macro, and change the
volume. Pages can be edited as in Phase 1 after the PC allows it, and are saved. `docs/DECISIONS.md` says what was checked, where, and **what was never tried**.

## What doesn't

- What a tile does can't be changed on the iPad. New tiles do nothing. That is Phase 3. Until then, only by editing `deck.json` while rustydeck is closed.
- Pages can't be added, renamed or removed, and tiles in a folder can't be edited. Phase 3.
- Music, stats, dials and the mixer are only on the example page. Phases 4 and 5.
- rustydeck doesn't start with Windows. Phase 7. After a restart, the owner has to open it.
- A tile can't be dropped onto a much larger one if that has nowhere to go. It springs back without saying why.
- A running macro can't be stopped. The longest wait in a macro is a minute per step.

## Where things are

| Path | What |
|---|---|
| `src/server.rs` | The two ports: what plain `http` and `https` answer, and `guard`, which checks every request |
| `src/live.rs` | The connection with an iPad: key first, then news and actions |
| `src/pairing.rs` | Codes, paired iPads, permission to edit |
| `src/deck.rs`, `starter.rs`, `store.rs` | The saved deck and its checks; the starter pages; reading and writing files |
| `src/actions.rs`, `keys.rs` | The kinds of action; shortcuts as text |
| `src/platform/windows/` | Keys, windows, sound, power and the tray icon. `tests.rs` uses a real window |
| `src/platform/other.rs` | The pretend PC on Linux. Writes each action to `pretend.log` |
| `web/src/deck/Main.svelte`, `remote.svelte.ts`, `keys.ts` | What the iPad opens; the real PC behind the deck, and saving; the pairing key |
| `web/src/deck/App.svelte`, `Pages.svelte`, `deck.svelte.ts` | The deck itself. It works with anything that is a `Pc` |
| `web/src/example/` | The pretend PC with music, stats and the mixer. Phases 4 and 5 move these parts into the deck |
| `web/src/pages/` | The PC page, and the page about the certificate |
| `web/e2e/pairing.ts`, `deck.ts`, `example.ts` | Use the real program in a real browser. Pictures land in `web/test-results` |

`.github/workflows/build.yml` runs on pull requests. Its artifact `rustydeck` is the program for the owner to try. `release.yml` is started by hand.

## Good to know

- A new kind of tile or action has to be added on both sides: `deck.rs` or `actions.rs`, and `deck.svelte.ts`. The PC refuses pages with anything it doesn't know.
- A change to the saved files needs a new version number, and code that brings old files along. An unknown version is set aside, and the owner sees the starter pages.
- Phase 3 lets the iPad change actions. Keep that behind `may_edit_until` in `live.rs`, and run `Action::check` on everything.
- The iPad's address stays `https://pc-name.local:47801/`, with the key after `#`.
- From Linux, Windows code can be checked with `cargo clippy --target x86_64-pc-windows-gnu` (needs `gcc-mingw-w64-x86-64`), and its tests run in Wine
  (started with `env -i`, and no Notepad left open).
- The test for the volume needs a sound device. GitHub's PC has none, and Wine can't change the volume, so the test then skips itself and still counts as passed.
- After a touch, browsers also send a click to whatever is there by then. `touch.ts` stops that, or a folder closes as soon as it opens.
- `font-stretch` with a percentage must not stand in the same CSS rule as `font`. The build merges them into something browsers refuse.
- Raise the version in `Cargo.toml` and `rustydeck.rc` for every build the owner tries. The PC page shows it.
- The owner replaces `rustydeck.exe` in the same folder each time, so that Windows keeps its firewall permission.
- The owner has the certificate installed, and a Home Screen icon for `https`. It asks for a code once, and then works.
- Ask questions with a form. Give exact steps. The owner doesn't code.

## Exact next step

Start Phase 3 when the owner asks. Flag plan changes first. The owner looks forward most to choosing the wallpaper (on the iPad and on the PC page), adding
icons, and choosing what a tile does. `web/src/deck/Wallpaper.svelte` draws the picture on all pages.
