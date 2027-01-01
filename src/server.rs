//! The web server: the iPad page, the PC page, and the live connection.

use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use axum::body::Body;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, DefaultBodyLimit, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use rust_embed::RustEmbed;
use serde::{Deserialize, Serialize};
use serde_json::json;
use socket2::{Domain, Protocol, Socket, Type};

use crate::net;
use crate::state::{App, Report};

/// The pages, built by Vite into `web/dist`.
#[derive(RustEmbed)]
#[folder = "web/dist"]
struct Pages;

/// Close a connection that has been silent for this long. The pages say something every second.
const SILENCE: Duration = Duration::from_secs(15);
const MOST_CONNECTIONS: usize = 24;
const LONGEST_MESSAGE: usize = 8 * 1024;
const LONGEST_OFFER: usize = 64 * 1024;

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

pub fn router(app: Arc<App>) -> Router {
    Router::new()
        .route("/live", get(live))
        .route("/api/video", post(video).layer(DefaultBodyLimit::max(LONGEST_OFFER)))
        .route("/api/pc", get(pc))
        .route("/rustydeck.cer", get(authority))
        .fallback(page)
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
    let path = request.uri().path();
    if (path == "/pc" || path == "/pc.html" || path == "/api/pc") && !peer.ip().to_canonical().is_loopback() {
        return refuse("open this page on the PC, from the rustydeck icon by the clock");
    }

    let mut response = next.run(request).await;
    let set = [
        (
            header::CONTENT_SECURITY_POLICY,
            "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; \
             base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        ),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "no-referrer"),
    ];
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

async fn page(method: Method, uri: Uri) -> Response {
    if method != Method::GET && method != Method::HEAD {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let file = match uri.path() {
        "/" => "index.html",
        "/test" => "test.html",
        "/pc" => "pc.html",
        other => other.trim_start_matches('/'),
    };
    let Some(found) = Pages::get(file) else { return (StatusCode::NOT_FOUND, "Not found").into_response() };
    let kind = match file.rsplit('.').next() {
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
    let keep = if file.starts_with("assets/") { "public, max-age=31536000, immutable" } else { "no-cache" };
    ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, keep)], Body::from(found.data)).into_response()
}

async fn authority(State(app): State<Arc<App>>) -> Response {
    match app.secure.as_ref().map(|s| s.certificate.authority_der()) {
        Some(Ok(der)) => ([(header::CONTENT_TYPE, "application/x-x509-ca-cert")], der).into_response(),
        _ => (StatusCode::NOT_FOUND, "There is no certificate").into_response(),
    }
}

async fn video(ConnectInfo(peer): ConnectInfo<SocketAddr>, offer: String) -> Response {
    let answered = net::address_towards(peer, &net::interfaces())
        .ok_or_else(|| "no address for the video".into())
        .and_then(|address| crate::video::answer(&offer, address.into()));
    match answered {
        Ok(answer) => answer.into_response(),
        Err(e) => {
            log::warn!("video test: {e}");
            (StatusCode::BAD_REQUEST, e.to_string()).into_response()
        }
    }
}

#[derive(Serialize)]
struct Link {
    url: String,
    /// The QR code, as an SVG image
    qr: String,
    label: String,
    direct: bool,
}

impl Link {
    fn new(url: String, label: &str, direct: bool) -> Link {
        let qr = qrcode::QrCode::new(&url).map(|code| {
            use qrcode::render::svg;
            code.render().min_dimensions(240, 240).dark_color(svg::Color("#242429")).light_color(svg::Color("#ffffff")).build()
        });
        Link { url, qr: qr.unwrap_or_default(), label: label.into(), direct }
    }
}

async fn pc(State(app): State<Arc<App>>) -> Response {
    let key = &app.test_key;
    let interfaces = net::interfaces();
    let named = app.name.as_ref().map(|n| Link::new(format!("http://{n}:{}/#key={key}", app.port), n, false));
    let numbered: Vec<Link> = net::addresses(&interfaces)
        .iter()
        .map(|a| Link::new(format!("http://{}:{}/#key={key}", a.ip, app.port), &a.network, a.direct))
        .collect();
    let secure =
        app.secure.as_ref().map(|s| Link::new(format!("https://{}:{}/#key={key}", s.certificate.name, s.port), &s.certificate.name, false));
    let body = json!({
        "version": env!("CARGO_PKG_VERSION"),
        "named": named,
        "numbered": numbered,
        "secure": secure,
        "publicNetworks": crate::platform::public_networks(),
        "visitors": app.visitors.list(),
    });
    ([(header::CACHE_CONTROL, "no-store")], Json(body)).into_response()
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum FromPage {
    Ping { n: u32 },
    Report { report: Box<Report> },
}

static CONNECTIONS: AtomicUsize = AtomicUsize::new(0);

struct Connection;

impl Connection {
    fn open() -> Option<Connection> {
        let claim = |n| (n < MOST_CONNECTIONS).then_some(n + 1);
        CONNECTIONS.try_update(Ordering::SeqCst, Ordering::SeqCst, claim).is_ok().then_some(Connection)
    }
}

impl Drop for Connection {
    fn drop(&mut self) {
        CONNECTIONS.fetch_sub(1, Ordering::SeqCst);
    }
}

async fn live(State(app): State<Arc<App>>, upgrade: WebSocketUpgrade) -> Response {
    let Some(connection) = Connection::open() else {
        return (StatusCode::SERVICE_UNAVAILABLE, "Too many connections").into_response();
    };
    upgrade.max_message_size(LONGEST_MESSAGE).on_upgrade(move |socket| async move {
        let _connection = connection;
        let mut known = None;
        talk(&app, socket, &mut known).await;
        app.visitors.left(known);
    })
}

/// Ends when the page leaves, goes silent or sends nonsense. The page then connects again by itself.
async fn talk(app: &App, mut socket: WebSocket, known: &mut Option<String>) {
    while let Ok(Some(Ok(message))) = tokio::time::timeout(SILENCE, socket.recv()).await {
        let Message::Text(text) = message else { continue };
        match serde_json::from_str(&text) {
            Ok(FromPage::Ping { n }) => {
                let pong = json!({ "type": "pong", "n": n }).to_string();
                if socket.send(Message::Text(pong.into())).await.is_err() {
                    return;
                }
            }
            Ok(FromPage::Report { report }) => app.visitors.report(*report, known),
            Err(e) => {
                log::warn!("a page sent something unexpected: {e}");
                return;
            }
        }
    }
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
