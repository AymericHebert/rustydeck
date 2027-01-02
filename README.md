# rustydeck

![rustydeck icon](assets/icon/web-192.png)

Turns an iPad into a control deck for a Windows PC. One Windows program serves a web app that the iPad opens in Safari.

**Early days.** So far: pairing, and pages that you build yourself in a window on the PC. Tiles open programs and websites, press shortcuts,
type texts, run macros and change the volume. They also show and control the music, and show how busy the PC is. One shows the voice call in Discord and controls it. With [rustymix](https://github.com/AymericHebert/rustymix) 0.7.0 or newer, a page or single tiles are its mixer. A page can come up by itself with a program. See [PLAN.md](PLAN.md) for where this is going.

## Build

Needs Rust and Node 22. The pages are built first, because they end up inside the program.

```
cd web && npm ci && npm run build && cd ..
cargo build --release
```

The server and pages also run on Linux, without the tray icon. Actions are then only written to `pretend.log` in the settings folder.

## Check a change

```
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
cd web && npm run check && npm test
cargo build && cd web && npm run e2e
```

`npm run e2e` uses the real program in a real browser. Set `BROWSER_CHANNEL=msedge`, or `BROWSER_PATH` to a browser.

On Windows, `cargo test` and `npm run e2e` press real keys and open Notepad, so leave the PC alone meanwhile.

## Licence

[MIT](LICENSE)

The pages use [Phosphor icons](https://phosphoricons.com) (MIT) and the font [Figtree](https://github.com/erikdkennedy/figtree)
(SIL Open Font License 1.1).
