//! rustydeck is a Windows program. This stand-in lets the server and the pages be tested on Linux.
//! It writes each action to `pretend.log` in the settings folder. A file `pretend-locked` there locks the pretend PC.

use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::actions::{Done, Failure, Volume};
use crate::edit::Program;
use crate::keys::Key;

static VOLUME: Mutex<Volume> = Mutex::new(Volume { level: 0.4, muted: false });

pub fn only_one() -> Option<()> {
    Some(())
}

pub fn open(page: &str) {
    println!("{page}");
}

pub fn complain(text: &str) {
    eprintln!("{text}");
}

pub fn public_networks() -> Vec<String> {
    Vec::new()
}

pub fn run(_page: &str) {
    loop {
        std::thread::park();
    }
}

fn folder() -> Option<PathBuf> {
    std::env::var_os("RUSTYDECK_DIR").map(PathBuf::from)
}

fn note(what: String) -> Done {
    let Some(folder) = folder() else { return Ok(()) };
    let file = std::fs::File::options().append(true).create(true).open(folder.join("pretend.log"));
    file.and_then(|mut f| writeln!(f, "{what}")).map_err(|e| Failure { reason: e.to_string(), more: None })
}

pub fn locked() -> Option<&'static str> {
    folder().is_some_and(|f| f.join("pretend-locked").exists()).then_some("The PC is locked")
}

pub fn handles(_scheme: &str) -> bool {
    true
}

pub fn open_target(target: &str, arguments: &str) -> Done {
    note(format!("open {target} {arguments}").trim_end().into())
}

pub fn programs() -> Vec<Program> {
    let program = |id: &str, name: &str, file: Option<&str>| Program { id: id.into(), name: name.into(), file: file.map(str::to_owned) };
    let mut all = vec![
        program("Pretend.Calculator_8wekyb3d8bbwe!App", "Calculator", None),
        program("Firefox-308046B0AF4A39CB", "Firefox", Some("firefox.exe")),
        program("Pretend.Paint", "Paint", Some("mspaint.exe")),
        program("Pretend.Zen", "Zen Browser", Some("zen.exe")),
        // As its installer really does it
        program("Pretend.Discord", "Discord", Some("Update.exe")),
        program("Pretend.Spotify", "Spotify", Some("Spotify.exe")),
        program("Pretend.Steam", "Steam", Some("steam.exe")),
        program("Pretend.BattleNet", "Battle.net", Some("Battle.net Launcher.exe")),
    ];
    all.extend((1..=60).map(|n| program(&format!("Pretend.{n}"), &format!("Some program {n}"), None)));
    all
}

pub fn program_picture(id: &str) -> Option<Vec<u8>> {
    (!id.ends_with('7')).then(|| include_bytes!("../../assets/icon/web-192.png").to_vec())
}

/// What the owner would do at the PC: the text in this file, or nothing for Cancel.
fn owner(file: &str) -> Result<Option<String>, Failure> {
    Ok(folder().and_then(|f| std::fs::read_to_string(f.join(file)).ok()))
}

pub fn record_shortcut() -> Result<Option<String>, Failure> {
    owner("pretend-shortcut")
}

pub fn choose_file(folder: bool) -> Result<Option<String>, Failure> {
    owner(if folder { "pretend-folder" } else { "pretend-file" })
}

pub fn bring_to_front(program: &str) -> Result<bool, Failure> {
    note(format!("front {program}")).map(|()| true)
}

pub fn press(keys: &[Key]) -> Done {
    note(format!("press {keys:?}"))
}

pub fn type_text(text: &str) -> Done {
    note(format!("type {text}"))
}

pub fn lock() -> Done {
    note("lock".into())
}

pub fn sleep() -> Done {
    note("sleep".into())
}

pub fn shut_down(restart: bool) -> Done {
    note(if restart { "restart" } else { "shut down" }.into())
}

pub fn volume() -> Option<Volume> {
    Some(*VOLUME.lock().unwrap())
}

pub fn set_volume(level: f32) -> Done {
    VOLUME.lock().unwrap().level = level;
    Ok(())
}

pub fn set_muted(muted: bool) -> Done {
    VOLUME.lock().unwrap().muted = muted;
    Ok(())
}

/// The tests play Discord here.
pub async fn discord() -> Option<tokio::net::UnixStream> {
    tokio::net::UnixStream::connect(folder()?.join("pretend-discord")).await.ok()
}

pub fn seal(open: &[u8]) -> Option<Vec<u8>> {
    Some(open.iter().map(|b| !b).collect())
}

pub fn unseal(sealed: &[u8]) -> Option<Vec<u8>> {
    seal(sealed)
}
