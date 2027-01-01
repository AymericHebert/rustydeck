# Handoff

**State:** Phase 0 is built. It is **not complete**: Wi-Fi, reconnection and video work on the
owner's PC and iPad. The `https` and USB-C tests are open.

## What exists

| Path | What |
|---|---|
| `src/main.rs` | Start, ports, settings folder, log |
| `src/server.rs` | Pages, live connection, and `guard`, which checks every request |
| `src/net.rs` | Own addresses and names, and who may connect |
| `src/cert.rs` | Certificate for the `https` test |
| `src/video.rs` | WebRTC test clip |
| `src/state.rs` | What the iPad pages report |
| `src/platform_windows.rs` | Tray icon, browser, message boxes, network type |
| `web/src/Ipad.svelte`, `Pc.svelte` | The two pages. Plain on purpose: the design is Phase 1 |
| `web/src/live.ts` | The connection that comes back by itself |
| `web/e2e/phase0.ts` | Uses the real program in a real browser |

`.github/workflows/build.yml` runs on pull requests. Its artifact `rustydeck` is the program for the owner to try.
`release.yml` is started by hand, and GitHub only shows its button once it is on `main`.

## Exact next step

1. Get the owner's `https` results: does the page open without a warning, and does **Keep screen on** work from the Home Screen?
2. Put them in the table in `docs/DECISIONS.md`, and fix what failed.
3. Decide between `http` and `https` with the owner. Use a form for questions.
4. Test the USB-C Ethernet adapter when it arrives.
5. Only then set Phase 0 to complete in `PLAN.md`, and wait for the owner to start Phase 1.
