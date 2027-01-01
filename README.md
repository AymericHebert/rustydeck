# rustydeck

![rustydeck icon](assets/icon/web-192.png)

Turns an iPad into a control deck for a Windows PC. One Windows program serves a web app that the iPad opens in Safari.

**Early days.** So far there are three designs to choose from, with a pretend PC behind them. See [PLAN.md](PLAN.md) for where this is going.

## Build

Needs Rust and Node 22. The pages are built first, because they end up inside the program.

```
cd web && npm ci && npm run build && cd ..
cargo build --release
```

The server and pages also run on Linux, without the tray icon.

## Check a change

```
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
cd web && npm run check && npm test
cargo build && cd web && npm run e2e
```

`npm run e2e` uses the real program in a real browser. Set `BROWSER_CHANNEL=msedge`, or `BROWSER_PATH` to a browser.

## Licence

[MIT](LICENSE)

The pages use [Phosphor icons](https://phosphoricons.com) (MIT), and the fonts [Figtree](https://github.com/erikdkennedy/figtree),
[B612](https://github.com/polarsys/b612) and [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License 1.1).
