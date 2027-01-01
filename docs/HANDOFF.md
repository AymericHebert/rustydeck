# Handoff

**State:** Phase 1 is complete. The owner chose the design Glass, recorded in `docs/DESIGN.md`. Phase 2 has not started.

## What works

The deck in its final look, with a pretend PC behind it: two pages of tiles, a folder, the mixer, now playing, and edit mode, in light and dark,
sideways and upright. `docs/DECISIONS.md` says what was checked, and how.

## What doesn't

- Nothing controls the PC. Actions only say what they would do. "Backup" always fails, to show what a failure looks like.
- No pairing. Plain `http` still serves everything. Phase 2 reduces it to installing the certificate.
- Changes to tiles are gone after closing the page. Only the theme is remembered.
- In the editor, what a tap, hold or swipe does is shown but can't be changed. Own pictures, page settings and dragging apps between mixer
  channels are missing. Those are Phases 3 and 5.
- A tile can't be dropped onto a much larger one if that has nowhere to go. It springs back without saying why.
- The PC page still has the plain look of Phase 0, and offers **Name** first, not **Secure (https)**. Phase 2 replaces it with the guided setup.
- The deck doesn't use the live connection yet. Only the page at `/test` does.

## Where things are

| Path | What |
|---|---|
| `web/src/deck/tokens.css` | The design in variables |
| `web/src/deck/App.svelte`, `deck.css` | The deck, every kind of tile, and the mixer |
| `web/src/deck/Pages.svelte`, `Tile.svelte`, `Control.svelte`, `Editor.svelte` | Swiping, moving and resizing; tiles; faders and dials; the editing panel |
| `web/src/deck/touch.ts`, `layout.ts`, `deck.svelte.ts` | Fingers; where tiles go; pages with undo |
| `web/src/deck/pc.svelte.ts`, `plan.ts` | The pretend PC and the example pages. Phase 2 replaces the actions and pages, Phases 4 and 5 the rest |
| `web/src/live.ts` | The connection that comes back by itself |
| `web/src/Test.svelte`, `Pc.svelte`, `look.css` | The connection test at `/test`, and the PC page |
| `web/e2e/deck.ts`, `connection.ts` | Use the real program in a real browser. Pictures of every page land in `web/test-results` |
| `src/main.rs`, `server.rs`, `net.rs`, `cert.rs`, `video.rs`, `state.rs`, `platform_windows.rs` | Start; pages and `guard`, which checks every request; who may connect; certificate; video test; test reports; tray icon |

`.github/workflows/build.yml` runs on pull requests. Its artifact `rustydeck` is the program for the owner to try. `release.yml` is started by hand.

## Good to know

- Saved layouts need room for two arrangements of each page, sideways and upright. See `Page` in `deck.svelte.ts`.
- The key for pairing stays in the address after `#`. The deck leaves it alone, and a test checks that.
- After a touch, browsers also send a click to whatever is there by then. `touch.ts` stops that, or a folder closes as soon as it opens.
- `font-stretch` with a percentage must not stand in the same CSS rule as `font`. The build merges them into something browsers refuse.
- Raise the version in `Cargo.toml` and `rustydeck.rc` for every build the owner tries. The PC page shows it.
- The owner replaces `rustydeck.exe` in the same folder each time, so that Windows keeps its firewall permission.
- The owner has the certificate installed, and a Home Screen icon for `https`. It opens the deck.
- Ask questions with a form. Give exact steps. The owner doesn't code.

## Exact next step

Start Phase 2 when the owner asks. Flag plan changes first. Then build pairing before any action, because nothing may work without it.
