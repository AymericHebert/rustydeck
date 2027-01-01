# Handoff

**State:** Phase 0 is complete. Everything in its test list works on the owner's PC and iPad. Phase 1 has not started.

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

## What doesn't exist yet

- No pairing and no actions. The pages are for testing only, and control nothing on the PC.
- Plain `http` still serves the test page. Phase 2 reduces it to installing the certificate.
- The PC page still offers **Name** first, not **Secure (https)**. Phase 2 replaces that page with the guided setup.

## Good to know for Phase 1

- **The iPad:** iPad Pro, iPadOS 27. The page gets 1366x992 points at 2x in landscape from the Home Screen. Design for that first.
- The owner already has the certificate installed, and a Home Screen icon for `https`.
- The three designs need fake data only. Serve them from rustydeck itself, so that the owner opens them on the real iPad: a pull
  request builds `rustydeck.exe`, and its link is `https://github.com/AymericHebert/rustydeck/actions/runs/<run>/artifacts/<artifact>`.
- Raise the version in `Cargo.toml` and `rustydeck.rc` for every build the owner tries. The PC page shows it.
- The owner replaces `rustydeck.exe` in the same folder each time, so that Windows keeps its firewall permission.
- rustymix's palette is in `src/look.rs` of https://github.com/AymericHebert/rustymix, which is public.
- `web/src/look.css` is a stand-in. Replace it.
- Ask questions with a form. Give exact steps. The owner doesn't code.

## Exact next step

Start Phase 1 when the owner asks: show three clearly different designs, and stop until they choose one.
