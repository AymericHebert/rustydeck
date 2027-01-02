//! The web server. It answers on two ports:
//! - plain `http`: how to install the certificate, and the PC page, which opens only on the PC itself;
//! - `https`: pairing and the deck.

use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener};
use std::sync::Arc;
use std::time::Instant;

use axum::body::Body;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use rust_embed::RustEmbed;
use serde::{Deserialize, Serialize};
use serde_json::json;
use socket2::{Domain, Protocol, Socket, Type};

use crate::deck::Wallpaper;
use crate::state::App;
use crate::{edit, live, net};

/// The pages, built by Vite into `web/dist`.
#[derive(RustEmbed)]
#[folder = "web/dist"]
struct Pages;

const LONGEST_REQUEST: usize = 2 * 1024;

/// One socket for IPv4 and IPv6, on every network. `guard` decides who gets an answer.
pub fn listen(port: u16) -> std::io::Result<TcpListener> {
    let both = || {
        let socket = Socket::new(Domain::IPV6, Type::STREAM, Some(Protocol::TCP))?;
        socket.set_only_v6(false)?;
        open(socket, (Ipv6Addr::UNSPECIFIED, port).into())
    };
    both().or_else(|e| {
        if e.kind() == std::io::ErrorKind::AddrInUse {
            return Err(e);
        }
        log::warn!("no IPv6 ({e}), using IPv4 only");
        open(Socket::new(Domain::IPV4, Type::STREAM, Some(Protocol::TCP))?, (Ipv4Addr::UNSPECIFIED, port).into())
    })
}

fn open(socket: Socket, address: SocketAddr) -> std::io::Result<TcpListener> {
    // On Windows this option would let another program take over the port, so only elsewhere
    #[cfg(unix)]
    socket.set_reuse_address(true)?;
    socket.bind(&address.into())?;
    socket.listen(128)?;
    socket.set_nonblocking(true)?;
    Ok(socket.into())
}

/// Plain `http`. An iPad gets only the page that explains the certificate, and the certificate.
pub fn setup_router(app: Arc<App>) -> Router {
    let on_the_pc = Router::new()
        .route("/pc", get(|| file("pc.html")))
        .route("/api/pc", get(pc))
        .route("/api/pc/code", post(make_code).delete(forget_code))
        .route("/api/pc/remove", post(remove))
        .route("/api/pc/wallpaper", post(set_wallpaper))
        .route("/api/pc/discord", post(connect_discord).delete(forget_discord))
        // Where the editor was before 0.6.0
        .route("/editor", get(|| async { Redirect::permanent("/pc") }))
        .route("/api/pc/live", get(live::on_the_pc))
        .merge(edit::routes())
        .merge(edit::picture_routes())
        .route_layer(middleware::from_fn(only_on_the_pc));
    let router = Router::new()
        .route("/", get(|| file("setup.html")))
        .route("/api/setup", get(setup))
        .route("/rustydeck.cer", get(authority))
        .merge(on_the_pc);
    finish(router, app)
}

/// `https`. Without pairing there is only the pairing itself, and an example that controls nothing. Nothing here can change the deck.
pub fn deck_router(app: Arc<App>) -> Router {
    let router = Router::new()
        .route("/", get(|| file("index.html")))
        .route("/example", get(|| file("example.html")))
        .route("/api/pair", post(pair))
        .route("/live", get(live::live))
        .merge(edit::picture_routes().route_layer(middleware::from_fn_with_state(app.clone(), edit::only_paired)));
    finish(router, app)
}

fn finish(router: Router<Arc<App>>, app: Arc<App>) -> Router {
    router
        .fallback(part)
        .layer(DefaultBodyLimit::max(LONGEST_REQUEST))
        .layer(middleware::from_fn_with_state(app.clone(), guard))
        .with_state(app)
}

/// Runs before everything else. Refuses outsiders, and websites that try to reach rustydeck through the browser.
async fn guard(State(app): State<Arc<App>>, ConnectInfo(peer): ConnectInfo<SocketAddr>, request: Request, next: Next) -> Response {
    let interfaces = net::interfaces();
    let refuse = |why: &'static str| {
        log::warn!("refused {}: {why}", peer.ip());
        (StatusCode::FORBIDDEN, why).into_response()
    };
    if !net::is_local_peer(peer.ip(), &interfaces) {
        return refuse("rustydeck only answers on the home network");
    }
    let headers = request.headers();
    let Some(host) = headers.get(header::HOST).and_then(|h| h.to_str().ok()) else { return refuse("no address in the request") };
    if !net::is_own_host(host, app.name.as_deref(), &interfaces) {
        return refuse("this address does not belong to rustydeck");
    }
    let changes_something = request.method() != Method::GET && request.method() != Method::HEAD;
    let origin_needed = changes_something || headers.contains_key(header::UPGRADE);
    if !from_own_page(headers, host, origin_needed) {
        return refuse("this request came from another website");
    }
    let mut response = next.run(request).await;
    // The page about the certificate looks whether a picture loads over https
    let secure = app.secure.as_ref().map(|s| format!("https://{}:{}", s.certificate.name, s.port)).unwrap_or_default();
    let policy = format!(
        "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob: {secure}; object-src 'none'; base-uri 'none'; \
         form-action 'none'; frame-ancestors 'none'"
    );
    if let Ok(policy) = HeaderValue::from_str(&policy) {
        response.headers_mut().insert(header::CONTENT_SECURITY_POLICY, policy);
    }
    let set = [(header::X_CONTENT_TYPE_OPTIONS, "nosniff"), (header::REFERRER_POLICY, "no-referrer")];
    for (name, value) in set {
        response.headers_mut().insert(name, HeaderValue::from_static(value));
    }
    response
}

fn from_own_page(headers: &HeaderMap, host: &str, needed: bool) -> bool {
    match headers.get(header::ORIGIN).map(|o| o.to_str().unwrap_or_default()) {
        None => !needed,
        Some(origin) => origin.strip_prefix("http://").or_else(|| origin.strip_prefix("https://")) == Some(host),
    }
}

async fn only_on_the_pc(ConnectInfo(peer): ConnectInfo<SocketAddr>, request: Request, next: Next) -> Response {
    if !peer.ip().to_canonical().is_loopback() {
        return (StatusCode::FORBIDDEN, "Open this page on the PC, from the rustydeck icon by the clock").into_response();
    }
    next.run(request).await
}

/// Scripts, pictures and so on. The pages themselves have their own addresses, each on one port only.
async fn part(method: Method, uri: Uri) -> Response {
    let name = uri.path().trim_start_matches('/');
    if name.ends_with(".html") || (method != Method::GET && method != Method::HEAD) {
        return not_found();
    }
    file(name).await
}

fn not_found() -> Response {
    (StatusCode::NOT_FOUND, "Not found").into_response()
}

async fn file(name: &str) -> Response {
    let Some(found) = Pages::get(name) else { return not_found() };
    let kind = match name.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript",
        Some("css") => "text/css",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("woff2") => "font/woff2",
        Some("ico") => "image/x-icon",
        _ => "application/octet-stream",
    };
    // Vite puts a fingerprint in the names under assets/, so those never change
    let keep = if name.starts_with("assets/") { "public, max-age=31536000, immutable" } else { "no-cache" };
    ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, keep)], Body::from(found.data)).into_response()
}

/// The reason goes straight to the owner's eyes.
fn refused(why: String) -> Response {
    (StatusCode::FORBIDDEN, why).into_response()
}

// ---- installing the certificate

async fn authority(State(app): State<Arc<App>>) -> Response {
    match app.secure.as_ref().map(|s| s.certificate.authority_der()) {
        Some(Ok(der)) => ([(header::CONTENT_TYPE, "application/x-x509-ca-cert")], der).into_response(),
        _ => (StatusCode::NOT_FOUND, "There is no certificate").into_response(),
    }
}

async fn setup(State(app): State<Arc<App>>) -> Response {
    Json(json!({ "secure": secure_address(&app) })).into_response()
}

fn secure_address(app: &App) -> Option<String> {
    app.secure.as_ref().map(|s| format!("https://{}:{}/", s.certificate.name, s.port))
}

// ---- pairing

#[derive(Deserialize)]
struct Pair {
    code: String,
    name: String,
}

async fn pair(State(app): State<Arc<App>>, Json(pair): Json<Pair>) -> Response {
    match app.devices.pair(pair.code.trim(), &pair.name, Instant::now()) {
        Ok(key) => ([(header::CACHE_CONTROL, "no-store")], Json(json!({ "key": key }))).into_response(),
        Err(why) => refused(why),
    }
}

// ---- the PC page

#[derive(Serialize)]
struct Link {
    url: String,
    /// The QR code, as an SVG image
    qr: String,
}

impl Link {
    fn new(url: String) -> Link {
        let qr = qrcode::QrCode::new(&url).map(|code| {
            use qrcode::render::svg;
            code.render().min_dimensions(240, 240).dark_color(svg::Color("#242429")).light_color(svg::Color("#ffffff")).build()
        });
        Link { url, qr: qr.unwrap_or_default() }
    }
}

async fn pc(State(app): State<Arc<App>>) -> Response {
    let now = Instant::now();
    let code = app.devices.code(now);
    let pair =
        code.as_ref().and_then(|c| c.digits.as_ref()).zip(secure_address(&app)).map(|(digits, a)| Link::new(format!("{a}#pair={digits}")));
    let made = app.secure.as_ref().map_or(0, |s| s.certificate.made());
    let devices = app.devices.list();
    let body = json!({
        "version": env!("CARGO_PKG_VERSION"),
        "setup": app.name.as_ref().map(|name| Link::new(format!("http://{name}:{}/", app.port))),
        "pair": pair,
        "code": code,
        "needCertificate": devices.iter().filter(|d| d.last_seen() < made).collect::<Vec<_>>(),
        "devices": devices,
        "publicNetworks": crate::platform::public_networks(),
        "problems": app.problems,
        "wallpaper": app.deck.pc_wallpaper(),
        "discord": app.discord.setup(),
    });
    ([(header::CACHE_CONTROL, "no-store")], Json(body)).into_response()
}

async fn make_code(State(app): State<Arc<App>>) -> StatusCode {
    app.devices.make_code(Instant::now());
    StatusCode::NO_CONTENT
}

async fn forget_code(State(app): State<Arc<App>>) -> StatusCode {
    app.devices.forget_code();
    StatusCode::NO_CONTENT
}

#[derive(Deserialize)]
struct Remove {
    id: String,
}

async fn remove(State(app): State<Arc<App>>, Json(what): Json<Remove>) -> Response {
    let removed = app.devices.remove(&what.id);
    app.tell_everyone();
    match removed {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(why) => (StatusCode::INTERNAL_SERVER_ERROR, why).into_response(),
    }
}

async fn set_wallpaper(State(app): State<Arc<App>>, Json(wallpaper): Json<Wallpaper>) -> Response {
    match app.deck.set_pc_wallpaper(wallpaper) {
        Ok(_) => StatusCode::NO_CONTENT.into_response(),
        Err(why) => refused(format!("This could not be saved: {why}.")),
    }
}

#[derive(Deserialize)]
struct Connect {
    application: String,
}

/// The owner says yes or no in Discord. The page asks `pc` how it goes.
async fn connect_discord(State(app): State<Arc<App>>, Json(what): Json<Connect>) -> Response {
    done(app.discord.connect(what.application.trim()))
}

async fn forget_discord(State(app): State<Arc<App>>) -> Response {
    done(app.discord.forget())
}

fn done(how: Result<(), String>) -> Response {
    how.map_or_else(refused, |()| StatusCode::NO_CONTENT.into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(origin: Option<&str>) -> HeaderMap {
        origin.iter().map(|o| (header::ORIGIN, HeaderValue::from_str(o).unwrap())).collect()
    }

    #[test]
    fn other_websites_are_refused() {
        let host = "gaming-pc.local:47800";
        assert!(from_own_page(&headers(Some("http://gaming-pc.local:47800")), host, true));
        assert!(from_own_page(&headers(None), host, false));
        for origin in ["https://evil.example", "http://gaming-pc.local", "http://gaming-pc.local:47800.evil.example", "null", ""] {
            assert!(!from_own_page(&headers(Some(origin)), host, false), "{origin:?} should be refused");
        }
        assert!(!from_own_page(&headers(None), host, true), "a live connection has to say where it comes from");
    }
}
