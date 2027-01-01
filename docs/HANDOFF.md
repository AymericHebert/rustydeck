# Handoff

**State:** Phase 1 is built, and waits for the owner to choose a design. Nothing of it was tried on the iPad yet. `docs/DESIGN.md` doesn't
exist, because it records the chosen design.

## What works

Three designs with a pretend PC behind them, made for the owner's iPad (1366x992 points sideways, 1024x1334 upright):

| Design | Idea | Edit mode |
|---|---|---|
| **Glass** | rustymix's sibling: frosted panes over a picture, thin lines | A sheet beside the tile |
| **Console** | The icon come to life: a screen on top, with real-looking keys, knobs and faders | The screen becomes the editor |
| **Blocks** | A poster: flat colour from edge to edge, numbers as large as their tile. A tile is its own slider | A tray at the bottom |

Each has two deck pages, a folder, the mixer, now playing, and edit mode, in light and dark. The bar on top switches design and theme, and can be hidden.
Checked with real touch events in Chromium. `docs/DECISIONS.md` says what was checked and what wasn't.

## What doesn't

- Nothing controls the PC. Actions only say what they would do. "Backup" always fails, to show what a failure looks like.
- Changes to tiles are gone after closing the page. Only the chosen design and theme are remembered.
- In the editor, what a tap, hold or swipe does is shown but can't be changed. Own pictures, page settings and dragging apps between mixer
  channels are missing. Those are Phases 3 and 5.
- A tile can't be dropped onto a much larger one if that has nowhere to go. It springs back without saying why.

## Where things are

| Path | What |
|---|---|
| `web/src/designs/Designs.svelte` | First page: the bar on top and the choice of three |
| `web/src/designs/Glass.svelte`, `Console.svelte`, `Blocks.svelte`, and a `.css` each | How each design looks. Only these differ |
| `web/src/designs/Pages.svelte`, `Tile.svelte`, `Control.svelte`, `Editor.svelte` | Shared: swiping, moving and resizing, tiles, faders and dials, the edit panel |
| `web/src/designs/touch.ts`, `layout.ts`, `deck.svelte.ts` | Shared: fingers, where tiles go, pages with undo |
| `web/src/designs/pc.svelte.ts`, `plans.ts` | The pretend PC and the example pages. Phase 2 replaces them |
| `web/e2e/designs.ts` | Uses all three with touches. Pictures of every page land in `web/test-results` |
| `web/src/Test.svelte`, `web/e2e/connection.ts` | Phase 0's test page, now at `/test`, and its checks |

The rest is as in Phase 0: `src/main.rs` (start), `src/server.rs` (pages and `guard`), `src/net.rs`, `src/cert.rs`, `src/video.rs`,
`src/state.rs`, `src/platform_windows.rs`.

## Good to know

- `font-stretch` with a percentage must not stand in the same rule as `font`. The build merges them into something browsers refuse.
- After a touch, browsers also send a click to whatever is there by then. `touch.ts` stops that, or a folder closes as soon as it opens.
- Raise the version in `Cargo.toml` and `rustydeck.rc` for every build the owner tries. The PC page shows it.
- The owner replaces `rustydeck.exe` in the same folder each time, so that Windows keeps its firewall permission.
- The owner has the certificate installed, and a Home Screen icon for `https`. It opens the designs.
- Ask questions with a form. Give exact steps. The owner doesn't code.

## Exact next step

Finish Phase 1. Don't start Phase 2.

1. Ask the owner, with a form, which design they choose, which parts of the others they want in it, and what annoyed them on the iPad.
2. Build that mix, and let them try it again until they approve.
3. Record it in `docs/DESIGN.md`: colours, spacing, tiles, type and animations. Turn them into shared CSS variables.
4. Delete the other two designs, their fonts and icon weights, and the bar on top.
5. Update the results in `docs/DECISIONS.md` and the status in `PLAN.md`.
