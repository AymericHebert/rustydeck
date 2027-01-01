#![cfg_attr(windows, windows_subsystem = "windows")]

mod cert;
mod net;
#[cfg_attr(windows, path = "platform_windows.rs")]
#[cfg_attr(not(windows), path = "platform_other.rs")]
mod platform;
mod server;
mod state;
mod video;

use std::net::{SocketAddr, TcpListener};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum_server::tls_rustls::RustlsConfig;
use cert::Certificate;
use state::{App, Secure, Visitors};

/// The iPad's Home Screen icon remembers the port, so it stays the same. The `https` test uses the next one.
const PORT: u16 = 47800;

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
    let (secure, secure_server) = match prepare_secure(&folder, port + 1) {
        Ok((secure, server)) => (Some(secure), Some(server)),
        Err(e) => {
            log::warn!("no https: {e}");
            (None, None)
        }
    };
    let app = Arc::new(App {
        name: net::local_name(),
        port,
        secure,
        test_key: format!("{:032x}", rand::random::<u128>()),
        visitors: Visitors::default(),
    });

    let service = server::router(app).into_make_service_with_connect_info::<SocketAddr>();
    let runtime = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().expect("the async runtime starts");
    if let Some((listener, tls)) = secure_server {
        let service = service.clone();
        runtime.spawn(async move {
            let served = match axum_server::from_tcp_rustls(listener, tls) {
                Ok(server) => server.serve(service).await,
                Err(e) => Err(e),
            };
            log::error!("the https server stopped: {served:?}");
        });
    }
    runtime.spawn(async move {
        let served = match axum_server::from_tcp(listener) {
            Ok(server) => server.serve(service).await,
            Err(e) => Err(e),
        };
        log::error!("the server stopped: {served:?}");
        platform::complain("rustydeck stopped answering. Quit it from the icon by the clock, and open it again.");
    });

    if std::env::args().all(|a| a != "--quiet") {
        platform::open(&page);
    }
    platform::run(&page);
    log::info!("rustydeck quits");
}

type SecureServer = (TcpListener, RustlsConfig);

fn prepare_secure(folder: &Path, port: u16) -> Result<(Secure, SecureServer), Box<dyn std::error::Error + Send + Sync>> {
    let name = net::local_name().ok_or("the PC's name can't be used in an address")?;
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

/// Starts a fresh log each time, so that it never grows large. It must never contain keys, typed text or macros.
fn start_log(folder: &Path) {
    use simplelog::{ConfigBuilder, LevelFilter, WriteLogger};
    let config = ConfigBuilder::new().add_filter_allow_str("rustydeck").build();
    if let Ok(file) = std::fs::File::create(folder.join("rustydeck.log")) {
        let _ = WriteLogger::init(LevelFilter::Info, config, file);
    }
}
