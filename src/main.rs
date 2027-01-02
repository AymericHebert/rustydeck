#![cfg_attr(windows, windows_subsystem = "windows")]

mod actions;
mod cert;
mod deck;
mod discord;
mod edit;
mod front;
mod keys;
mod live;
mod media;
mod mixer;
mod net;
mod pairing;
mod pictures;
mod platform;
mod server;
mod starter;
mod state;
mod stats;
mod store;
mod temperature;
mod watching;

use std::net::{SocketAddr, TcpListener};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use axum_server::tls_rustls::RustlsConfig;
use cert::Certificate;
use deck::DeckStore;
use discord::Discord;
use mixer::Mixer;
use pairing::Devices;
use pictures::Pictures;
use state::{App, Kept, Secure};

/// Plain `http`. The deck uses `https` on the next one. The iPad's Home Screen icon remembers it, so it stays the same.
const PORT: u16 = 47800;
const LOOK_AT_VOLUME_EVERY: Duration = Duration::from_millis(300);

fn main() {
    let folder = settings_folder();
    start_log(&folder);
    let port = std::env::var("RUSTYDECK_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(PORT);
    let page = format!("http://localhost:{port}/pc");

    let Some(_only_one) = platform::only_one() else {
        platform::open(&page);
        return;
    };
    log::info!("rustydeck {} starts", env!("CARGO_PKG_VERSION"));

    let listener = match server::listen(port) {
        Ok(listener) => listener,
        Err(e) => {
            log::error!("port {port}: {e}");
            platform::complain(&format!(
                "rustydeck can't start, because port {port} can't be used.\n\nAnother program may be using it. Restart the PC and try again.\n\n{e}"
            ));
            return;
        }
    };
    let mut problems = Vec::new();
    let (secure, secure_server) = match prepare_secure(&folder, port + 1) {
        Ok((secure, server)) => (Some(secure), Some(server)),
        Err(e) => {
            log::error!("no https: {e}");
            problems.push(format!("The deck can't be opened on an iPad, because {e}."));
            (None, None)
        }
    };
    let (devices, problem) = Devices::load(folder.join("devices.json"));
    problems.extend(problem);
    let (deck, problem) = DeckStore::load(folder.join("deck.json"));
    problems.extend(problem);
    let (discord, problem) = Discord::load(folder.join("discord.json"));
    problems.extend(problem);
    let mixer = Mixer::load(folder.join("rustymix.json"));
    let pictures = Pictures::new(folder.join("pictures"));
    // A deck that was set aside may still get repaired, and then needs its pictures
    if !store::has_set_aside(&folder, "deck.json") {
        pictures.sweep(&deck.pictures());
    }
    let app = Arc::new(App::new(port, secure, Kept { devices, deck, pictures, discord, mixer }, problems));
    app.look_at_volume();
    watch_volume(app.clone());
    stats::watch(&app);
    temperature::watch(&app);
    media::watch(&app);
    front::watch(&app);

    let runtime = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().expect("the async runtime starts");
    runtime.spawn(discord::run(app.clone()));
    runtime.spawn(mixer::run(app.clone()));
    if let Some((listener, tls)) = secure_server {
        let service = server::deck_router(app.clone()).into_make_service_with_connect_info::<SocketAddr>();
        runtime.spawn(async move {
            let served = match axum_server::from_tcp_rustls(listener, tls) {
                Ok(server) => server.serve(service).await,
                Err(e) => Err(e),
            };
            log::error!("the https server stopped: {served:?}");
            platform::complain(STOPPED);
        });
    }
    let service = server::setup_router(app).into_make_service_with_connect_info::<SocketAddr>();
    runtime.spawn(async move {
        let served = match axum_server::from_tcp(listener) {
            Ok(server) => server.serve(service).await,
            Err(e) => Err(e),
        };
        log::error!("the server stopped: {served:?}");
        platform::complain(STOPPED);
    });

    if std::env::args().all(|a| a != "--quiet") {
        platform::open(&page);
    }
    platform::run(&page);
    log::info!("rustydeck quits");
}

const STOPPED: &str = "rustydeck stopped answering. Quit it from the icon by the clock, and open it again.";

/// Windows could also report changes by itself, but a look is cheap, and it notices a new sound device too.
fn watch_volume(app: Arc<App>) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(LOOK_AT_VOLUME_EVERY);
            if app.devices.anyone_connected() {
                app.look_at_volume();
            }
        }
    });
}

type SecureServer = (TcpListener, RustlsConfig);

fn prepare_secure(folder: &Path, port: u16) -> Result<(Secure, SecureServer), Box<dyn std::error::Error + Send + Sync>> {
    let name = net::local_name()
        .ok_or("the PC's name has characters that don't work in an address. Rename the PC, with only letters A to Z, digits and hyphens")?;
    let certificate = Certificate::load_or_create(&folder.join("certificate.json"), &name)?;
    let config = RustlsConfig::from_config(certificate.server_config()?);
    Ok((Secure { port, certificate }, (server::listen(port)?, config)))
}

fn settings_folder() -> PathBuf {
    let folder = match std::env::var_os("RUSTYDECK_DIR") {
        Some(folder) => folder.into(),
        None => dirs::config_dir().unwrap_or_else(std::env::temp_dir).join("rustydeck"),
    };
    if let Err(e) = std::fs::create_dir_all(&folder) {
        eprintln!("{}: {e}", folder.display());
    }
    folder
}

/// Starts a fresh log each time, so that it never grows large. It must never contain keys, typed text, macros, or what the owner
/// listens to and uses.
fn start_log(folder: &Path) {
    use simplelog::{ConfigBuilder, LevelFilter, WriteLogger};
    let config = ConfigBuilder::new().add_filter_allow_str("rustydeck").build();
    if let Ok(file) = std::fs::File::create(folder.join("rustydeck.log")) {
        let _ = WriteLogger::init(LevelFilter::Info, config, file);
    }
}
