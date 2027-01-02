//! rustydeck is a Windows program. This stand-in lets the server and the pages be tested on Linux.
//! It writes each action to `pretend.log` in the settings folder. Files there play the owner at the PC:
//! `pretend-locked` locks it, `pretend-front` holds the name of the program in front, and `pretend-silence` stops the music programs.

use std::collections::BTreeSet;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;

use crate::actions::{Done, Failure, Volume};
use crate::edit::{OpenProgram, Program};
use crate::keys::Key;
use crate::media::{Can, Command, Song};
use crate::stats::{Gauge, Reading, Readings};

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

/// And rustymix here. `rustymix.exe` in the settings folder is where it runs from.
pub async fn rustymix() -> Option<(tokio::net::UnixStream, Option<PathBuf>)> {
    let pipe = tokio::net::UnixStream::connect(folder()?.join("pretend-rustymix")).await.ok()?;
    Some((pipe, folder().map(|f| f.join("rustymix.exe")).filter(|f| f.exists())))
}

pub fn seal(open: &[u8]) -> Option<Vec<u8>> {
    Some(open.iter().map(|b| !b).collect())
}

pub fn unseal(sealed: &[u8]) -> Option<Vec<u8>> {
    seal(sealed)
}

// ---- what the PC tells

/// Numbers that stay the same, apart from the processor's, so that its graph has a shape.
pub struct Meter(Instant);

impl Meter {
    pub fn new() -> Meter {
        Meter(Instant::now())
    }

    pub fn read(&mut self, wanted: &BTreeSet<Gauge>) -> Readings {
        let wave = 40.0 + 25.0 * (self.0.elapsed().as_secs_f64() / 4.0).sin();
        let read = |gauge: &Gauge| match gauge {
            Gauge::Cpu => Some(wave.into()),
            // Comes from elsewhere
            Gauge::CpuTemperature => None,
            Gauge::Memory => Some(Reading::memory(15 << 30, 32 << 30)),
            Gauge::Gpu => Some(61.0.into()),
            Gauge::GpuTemperature => Some(58.0.into()),
            Gauge::GpuMemory => Some(Reading::memory(3 << 30, 12 << 30)),
            Gauge::Download => Some(84.2.into()),
            Gauge::Upload => Some(3.4.into()),
        };
        wanted.iter().filter(|g| **g != Gauge::CpuTemperature).map(|g| (*g, read(g))).collect()
    }
}

/// Where a program runs from, if it is open.
pub fn running(program: &str) -> Option<PathBuf> {
    let path = folder()?.join("pretend-programs").join(program);
    path.is_file().then_some(path)
}

pub fn without_a_window(_command: &mut std::process::Command) {}

pub fn program_in_front() -> Option<String> {
    let name = std::fs::read_to_string(folder()?.join("pretend-front")).ok()?;
    Some(name.trim().to_owned()).filter(|n| !n.is_empty())
}

pub fn open_programs() -> Vec<OpenProgram> {
    let open = |file: &str, title: &str| OpenProgram { file: file.into(), title: title.into() };
    vec![
        open("zen.exe", "Zen Browser"),
        open("Diablo IV.exe", "Diablo IV"),
        open("Discord.exe", "Friends - Discord"),
        open("explorer.exe", "Downloads"),
    ]
}

struct Playing {
    song: usize,
    plays: bool,
    position: f64,
    at: Instant,
}

const SONGS: [(&str, &str, f64, &[u8]); 2] = [
    ("Midnight Circuit", "Paper Lanterns", 214.0, include_bytes!("../../assets/icon/web-192.png")),
    (
        "A much longer title that doesn't fit on any tile",
        "The Very Long Names of Artists",
        187.0,
        include_bytes!("../../assets/icon/web-512.png"),
    ),
];

static PLAYING: Mutex<Option<Playing>> = Mutex::new(None);

/// A music program with two songs.
pub struct Player;

impl Player {
    pub fn new() -> Player {
        let start = || Playing { song: 0, plays: true, position: 30.0, at: Instant::now() };
        PLAYING.lock().unwrap().get_or_insert_with(start);
        Player
    }

    pub fn song(&mut self) -> Option<Song> {
        if folder().is_some_and(|f| f.join("pretend-silence").exists()) {
            return None;
        }
        let playing = PLAYING.lock().unwrap();
        let now = playing.as_ref()?;
        let (title, artist, length, _) = SONGS[now.song];
        let position = now.position + if now.plays { now.at.elapsed().as_secs_f64() } else { 0.0 };
        let can = Can { toggle: true, next: true, previous: true, seek: true };
        Some(Song {
            title: title.into(),
            artist: artist.into(),
            playing: now.plays,
            length: Some(length),
            position: position % length,
            rate: 1.0,
            can,
            framed: false,
        })
    }

    pub fn cover(&mut self) -> Option<Vec<u8>> {
        PLAYING.lock().unwrap().as_ref().map(|now| SONGS[now.song].3.to_vec())
    }
}

pub fn play(command: Command) -> Done {
    if let Some(now) = PLAYING.lock().unwrap().as_mut() {
        if now.plays {
            now.position += now.at.elapsed().as_secs_f64();
        }
        now.at = Instant::now();
        match command {
            Command::Play => now.plays = true,
            Command::Pause => now.plays = false,
            Command::Next | Command::Previous => (now.song, now.position) = (1 - now.song, 0.0),
            Command::Seek { to } => now.position = to,
        }
    }
    note(format!("music {command:?}"))
}
