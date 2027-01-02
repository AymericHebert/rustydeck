//! What the editor needs beside the live connection: pictures, the installed programs, imported pages, and questions on the PC's screen.
//! Only on the PC itself. An iPad gets the pictures, and nothing else of this.

use std::collections::BTreeMap;
use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::actions::{Action, Failure, failed};
use crate::deck::{Deck, Page, Saved, VERSION};
use crate::pictures::{self, LARGEST, PictureId};
use crate::platform;
use crate::state::App;

/// Pictures make an exported file large.
const LARGEST_IMPORT: usize = 64 * 1024 * 1024;

pub fn routes() -> Router<Arc<App>> {
    Router::new()
        .route("/api/edit/picture", post(add_picture).layer(DefaultBodyLimit::max(LARGEST)))
        .route("/api/edit/import", post(import).layer(DefaultBodyLimit::max(LARGEST_IMPORT)))
        .route("/api/edit/check", post(check).layer(DefaultBodyLimit::max(256 * 1024)))
        .route("/api/edit/programs", get(programs))
        .route("/api/edit/open-programs", get(open_programs))
        .route("/api/edit/program-picture", get(program_picture))
        .route("/api/edit/record", post(record))
        .route("/api/edit/choose", post(choose))
}

pub fn picture_routes() -> Router<Arc<App>> {
    Router::new()
        .route("/api/picture/{id}", get(picture))
        .route("/api/cover/{id}", get(cover))
        .route("/api/face/{*face}", get(face))
        .route("/api/app/{app}", get(app_picture))
}

/// The iPad shows its key with every request.
fn device(app: &App, headers: &HeaderMap) -> Option<String> {
    let key = headers.get(header::AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")?;
    app.devices.who_has(key)
}

pub async fn only_paired(State(app): State<Arc<App>>, request: Request, next: Next) -> Response {
    match device(&app, request.headers()) {
        Some(_) => next.run(request).await,
        None => (StatusCode::UNAUTHORIZED, "This device is not paired.").into_response(),
    }
}

/// The reason goes straight to the owner's eyes.
fn refused(why: impl Into<String>) -> Response {
    (StatusCode::FORBIDDEN, why.into()).into_response()
}

/// Work that waits for Windows, or for the owner.
async fn beside<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, Response> {
    tokio::task::spawn_blocking(work).await.map_err(|_| refused("rustydeck made a mistake."))
}

// ---- pictures

async fn add_picture(State(app): State<Arc<App>>, bytes: Bytes) -> Response {
    match app.pictures.add(&bytes) {
        Ok(id) => Json(json!({ "id": id })).into_response(),
        Err(why) => refused(why),
    }
}

async fn picture(State(app): State<Arc<App>>, Path(id): Path<PictureId>) -> Response {
    match app.pictures.read(&id) {
        // The name comes from the contents, so these never change
        Some((bytes, kind)) => {
            ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, "private, max-age=31536000, immutable")], bytes).into_response()
        }
        None => (StatusCode::NOT_FOUND, "There is no such picture").into_response(),
    }
}

/// Of somebody in the call. Discord's address for a picture changes with the picture.
async fn face(State(app): State<Arc<App>>, Path(face): Path<String>) -> Response {
    match beside(move || app.discord.face(&face)).await {
        Ok(Some(png)) => ([(header::CONTENT_TYPE, "image/png"), (header::CACHE_CONTROL, "private, max-age=86400")], png).into_response(),
        Ok(None) => (StatusCode::NOT_FOUND, "There is no such picture").into_response(),
        Err(why) => why,
    }
}

/// Of an app that the mixer shows just now.
async fn app_picture(State(app): State<Arc<App>>, Path(name): Path<String>) -> Response {
    match app.mixer.picture(&name).await {
        Some(png) => ([(header::CONTENT_TYPE, "image/png"), (header::CACHE_CONTROL, "no-store")], png).into_response(),
        None => (StatusCode::NOT_FOUND, "There is no such picture").into_response(),
    }
}

/// The cover of what plays now. It is never saved on the PC.
async fn cover(State(app): State<Arc<App>>, Path(id): Path<PictureId>) -> Response {
    let found = app.media.lock().unwrap().cover(&id);
    match found.and_then(|bytes| pictures::kind(&bytes).map(|kind| (bytes, kind))) {
        Some((bytes, kind)) => ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, "no-store")], bytes.to_vec()).into_response(),
        None => (StatusCode::NOT_FOUND, "There is no such cover").into_response(),
    }
}

// ---- installed programs

/// A program from the Start menu.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Program {
    /// What Windows calls it. Opens as `shell:AppsFolder\<id>`.
    pub id: String,
    pub name: String,
    /// The file name, such as `notepad.exe`, if Windows tells. For finding its window.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

async fn programs(State(app): State<Arc<App>>) -> Response {
    let found = match beside(platform::programs).await {
        Ok(found) => found,
        Err(why) => return why,
    };
    *app.programs.lock().unwrap() = found.iter().map(|p| p.id.clone()).collect();
    ([(header::CACHE_CONTROL, "no-store")], Json(found)).into_response()
}

/// A program with a window. Most games have no file name in the Start menu, so this is how they are found.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct OpenProgram {
    pub file: String,
    /// The title of its window, for telling two apart
    pub title: String,
}

async fn open_programs() -> Response {
    match beside(platform::open_programs).await {
        Ok(found) => ([(header::CACHE_CONTROL, "no-store")], Json(found)).into_response(),
        Err(why) => why,
    }
}

#[derive(Deserialize)]
struct Which {
    id: String,
}

async fn program_picture(State(app): State<Arc<App>>, Query(which): Query<Which>) -> Response {
    // Windows could be asked about any file this way, so only for what is in the list
    if !app.programs.lock().unwrap().contains(&which.id) {
        return (StatusCode::NOT_FOUND, "There is no such program").into_response();
    }
    match beside(move || platform::program_picture(&which.id)).await {
        Ok(Some(png)) => ([(header::CONTENT_TYPE, "image/png"), (header::CACHE_CONTROL, "no-store")], png).into_response(),
        Ok(None) => (StatusCode::NOT_FOUND, "It has no picture").into_response(),
        Err(why) => why,
    }
}

// ---- questions on the PC's screen

fn answer(given: Result<Option<String>, Failure>) -> Response {
    match given {
        Ok(text) => Json(json!({ "text": text })).into_response(),
        Err(why) => refused(why.more.unwrap_or(format!("{}.", why.reason))),
    }
}

fn ask(question: impl FnOnce() -> Result<Option<String>, Failure>) -> Result<Option<String>, Failure> {
    static ASKING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    ASKING.clear_poison();
    let Ok(_one) = ASKING.try_lock() else { return failed("A window on the PC is still waiting for you") };
    match platform::locked() {
        Some(why) => failed(why),
        None => question(),
    }
}

async fn record() -> Response {
    beside(|| ask(platform::record_shortcut)).await.map_or_else(|why| why, answer)
}

#[derive(Deserialize)]
struct Choose {
    folder: bool,
}

async fn choose(Json(what): Json<Choose>) -> Response {
    beside(move || ask(|| platform::choose_file(what.folder))).await.map_or_else(|why| why, answer)
}

// ---- checking and importing

/// Says what is wrong with an action before it is saved, so that one mistake never stops the editing.
async fn check(Json(action): Json<Action>) -> Response {
    match action.check() {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(why) => refused(format!("This doesn't work: {why}.")),
    }
}

/// Exported pages, as the editor writes them.
#[derive(Deserialize)]
struct Exported {
    rustydeck: u32,
    pages: Vec<Page>,
    actions: BTreeMap<String, Saved>,
    #[serde(default)]
    pictures: BTreeMap<PictureId, String>,
}

/// Reads an exported file, and gives back its pages and what they do. Nothing is saved until the owner has seen that and agreed,
/// apart from the pictures, which do nothing and are removed again if nobody uses them.
async fn import(State(app): State<Arc<App>>, bytes: Bytes) -> Response {
    match read_export(&bytes) {
        Err(why) => refused(why),
        Ok((pages, actions, pictures)) => {
            for (id, bytes) in pictures {
                match app.pictures.add(&bytes) {
                    Ok(found) if found == id => {}
                    Ok(_) => return refused("A picture in this file is damaged."),
                    Err(why) => return refused(why),
                }
            }
            Json(json!({ "pages": pages, "actions": actions })).into_response()
        }
    }
}

type Imported = (Vec<Page>, BTreeMap<String, Saved>, Vec<(PictureId, Vec<u8>)>);

fn read_export(bytes: &[u8]) -> Result<Imported, String> {
    let kind: serde_json::Value = serde_json::from_slice(bytes).map_err(|_| "This file doesn't come from rustydeck.")?;
    match kind["rustydeck"].as_u64() {
        None => return Err("This file doesn't come from rustydeck.".into()),
        Some(version) if version > VERSION.into() => return Err("This file comes from a newer rustydeck. Update this one first.".into()),
        Some(_) => {}
    }
    let found: Exported = serde_json::from_value(kind).map_err(|e| format!("This file is damaged: {e}."))?;
    log::info!("reading an exported file of version {}", found.rustydeck);
    let mut deck = Deck::new(found.pages, found.actions);
    deck.check().map_err(|why| format!("This file is damaged: {why}."))?;
    deck.new_ids();
    let pictures = found.pictures.into_iter().map(|(id, text)| {
        let bytes = BASE64_STANDARD.decode(text).map_err(|_| "A picture in this file is damaged.")?;
        Ok((id, bytes))
    });
    Ok((deck.pages, deck.actions, pictures.collect::<Result<_, String>>()?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::starter;

    fn exported() -> serde_json::Value {
        let deck = starter::deck();
        json!({ "rustydeck": VERSION, "pages": deck.pages, "actions": deck.actions, "pictures": {} })
    }

    fn read(file: &serde_json::Value) -> Result<Imported, String> {
        read_export(file.to_string().as_bytes())
    }

    /// Otherwise an imported “calculator” could quietly become, or use, the one that is there.
    #[test]
    fn imported_pages_and_actions_get_new_ids() {
        let before = starter::deck();
        let (pages, actions, _) = read(&exported()).unwrap();
        assert_eq!(pages.len(), before.pages.len());
        assert_eq!(actions.len(), before.actions.len());
        assert!(actions.keys().all(|id| !before.actions.contains_key(id)));
        assert!(pages.iter().all(|p| before.pages.iter().all(|b| b.id != p.id)));
        let (old, new) = (&before.pages[0].tiles, &pages[0].tiles);
        for (old, new) in old.iter().zip(new).flat_map(|(o, n)| std::iter::once((o, n)).chain(o.inside.iter().zip(&n.inside))) {
            let does =
                |tile: &crate::deck::Tile, all: &BTreeMap<String, Saved>| tile.does.values().map(|id| all[id].clone()).collect::<Vec<_>>();
            assert_eq!(does(old, &before.actions), does(new, &actions));
        }
    }

    #[test]
    fn wrong_files_are_refused() {
        let with = |path: &str, value: serde_json::Value| {
            let mut file = exported();
            *file.pointer_mut(path).unwrap() = value;
            file
        };
        assert!(read(&with("/rustydeck", 99.into())).unwrap_err().contains("newer"));
        for (path, value) in [
            ("/rustydeck", "x".into()),
            ("/pages", json!([])),
            ("/actions", json!({})),
            ("/pages/0/tiles/1/does", json!({ "tap": "not-there" })),
            ("/actions/calculator", json!({ "name": "Calculator", "do": "format", "what": "c" })),
            ("/actions/calculator/target", "".into()),
            ("/pages/0/wallpaper", json!({ "picture": "../../secret" })),
            ("/pictures", json!({ "../x": "" })),
            ("/pictures", json!({ "00112233445566778899aabbccddeeff": "not base64!" })),
        ] {
            let mut file = exported();
            file["pages"][0]["wallpaper"] = json!({ "ready": "hills" });
            *file.pointer_mut(path).unwrap() = value;
            assert!(read(&file).is_err(), "{path} should be refused");
        }
        assert!(read_export(b"PK\x03\x04").unwrap_err().contains("doesn't come from rustydeck"));
    }
}
