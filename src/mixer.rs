//! rustymix's mixer, through the connection that rustymix offers to programs of the same Windows user. Its side of it is in
//! `src/link.rs` there.
//!
//! Which apps are open goes only to paired iPads, and only while one shows the mixer. Their names are never logged.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWrite, AsyncWriteExt, BufReader, Lines, ReadHalf, WriteHalf};
use tokio::sync::{mpsc, oneshot};

use crate::actions::{Done, failed};
use crate::state::App;
use crate::{pictures, platform, store};

/// The version of the connection that this program knows.
const LINK: u64 = 1;
const PROGRAM: &str = "rustymix.exe";

/// How often to look whether rustymix has opened: while somebody waits for it, and otherwise.
const LOOK: Duration = Duration::from_millis(700);
const LOOK_IDLE: Duration = Duration::from_secs(3);
/// rustymix needs a moment until it can be talked with. One that never can is too old.
const TO_OPEN: Duration = Duration::from_secs(4);
/// It gives every app its own volume back before it is gone.
const TO_CLOSE: Duration = Duration::from_secs(6);
const TO_START: Duration = Duration::from_secs(12);
const TO_ANSWER: Duration = Duration::from_secs(4);
const MOST_WAITING: usize = 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Game,
    Chat,
    Media,
    Aux,
    Mic,
    Master,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// Nobody has looked yet
    #[default]
    Unknown,
    Closed,
    Starting,
    /// From before it could be talked with
    Old,
    /// From after this rustydeck
    Newer,
    /// The owner doesn't want it, in rustymix's settings
    Off,
    Ready,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Fader {
    volume: f32,
    muted: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Headset {
    /// In percent. Missing while the headset is off.
    level: Option<u8>,
    charging: bool,
}

/// Everything but the meters and the apps.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Faders {
    /// Game, Chat, Media and Aux
    groups: [Fader; 4],
    mic: Fader,
    master: Fader,
    /// The ChatMix, from -1 for all Game to 1 for all Chat
    balance: f32,
    /// The wheel on the headset sets that
    wheel: bool,
    headset: Option<Headset>,
}

/// What a page shows, whether rustymix is open or not.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Shown {
    pub state: State,
    /// Whether an iPad can start it
    startable: bool,
    faders: Option<Faders>,
}

/// An app that has sound open.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Sound {
    /// Such as `discord.exe`
    key: String,
    name: String,
    group: String,
    playing: bool,
    icon: bool,
}

/// Game, Chat, Media, Aux, the microphone, and everything together
pub type Levels = [f32; 6];

/// What an iPad may ask for.
#[derive(Debug, Deserialize)]
#[serde(tag = "do", rename_all = "lowercase")]
pub enum Wish {
    Volume { channel: Channel, level: f32 },
    Mute { channel: Channel, on: bool },
    Balance { to: f32 },
    Move { app: String, to: Channel },
    Start,
}

impl Wish {
    /// While Windows is locked, only what is no more than turning a knob.
    pub fn works_while_locked(&self) -> bool {
        !matches!(self, Wish::Move { .. } | Wish::Start)
    }

    fn question(&self) -> Option<Value> {
        Some(match self {
            Wish::Volume { channel, level } => json!({ "type": "set", "channel": channel, "volume": level.clamp(0.0, 1.0) }),
            Wish::Mute { channel, on } => json!({ "type": "set", "channel": channel, "muted": on }),
            Wish::Balance { to } => json!({ "type": "balance", "position": to.clamp(-1.0, 1.0) }),
            Wish::Move { app, to } => json!({ "type": "move", "app": app, "to": to }),
            Wish::Start => return None,
        })
    }
}

enum Order {
    Do(Wish, oneshot::Sender<Done>),
    Picture(String, oneshot::Sender<Option<Vec<u8>>>),
}

/// What rustymix says, one line each.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Said {
    Hello { version: String, link: u64 },
    Mixer { is: Option<Faders> },
    Levels { is: Levels },
    Apps { is: Vec<Sound> },
    Icon { app: String, side: u32, bgra: Option<String> },
    Done { n: u64, ok: bool, reason: Option<String> },
}

#[derive(Default)]
struct Now {
    shown: Shown,
    levels: Levels,
    apps: Vec<Sound>,
    /// Their pictures as PNG, once a page has asked
    pictures: HashMap<String, Vec<u8>>,
}

#[derive(Serialize, Deserialize)]
struct Saved {
    version: u32,
    /// Where rustymix was when it was last open
    program: Option<PathBuf>,
}

const VERSION: u32 = 1;

pub struct Mixer {
    file: PathBuf,
    program: Mutex<Option<PathBuf>>,
    now: Mutex<Now>,
    orders: mpsc::Sender<Order>,
    /// Until `run` takes it
    start: Mutex<Option<mpsc::Receiver<Order>>>,
}

impl Mixer {
    /// If the file can't be used, rustymix only has to be opened once more on the PC.
    pub fn load(file: PathBuf) -> Mixer {
        let good = |saved: &Saved| if saved.version == VERSION { Ok(()) } else { Err(format!("version {} is not known", saved.version)) };
        let saved = store::read(&file, good).ok().flatten();
        let (orders, todo) = mpsc::channel(MOST_WAITING);
        let program = Mutex::new(saved.and_then(|s: Saved| s.program));
        Mixer { file, program, now: Mutex::default(), orders, start: Mutex::new(Some(todo)) }
    }

    pub fn shown(&self) -> Shown {
        self.now.lock().unwrap().shown.clone()
    }

    pub fn levels(&self) -> Levels {
        self.now.lock().unwrap().levels
    }

    pub fn apps(&self) -> Vec<Sound> {
        self.now.lock().unwrap().apps.clone()
    }

    pub async fn wish(&self, wish: Wish) -> Done {
        let (done, answer) = oneshot::channel();
        if self.orders.try_send(Order::Do(wish, done)).is_err() {
            return failed("Still busy");
        }
        match tokio::time::timeout(TO_ANSWER, answer).await {
            Ok(Ok(done)) => done,
            _ => failed("rustymix did not answer"),
        }
    }

    /// The picture of an app that the mixer shows just now, and of no other.
    pub async fn picture(&self, app: &str) -> Option<Vec<u8>> {
        {
            let now = self.now.lock().unwrap();
            if !now.apps.iter().any(|a| a.key == app && a.icon) {
                return None;
            }
            if let Some(known) = now.pictures.get(app) {
                return Some(known.clone());
            }
        }
        let (done, answer) = oneshot::channel();
        self.orders.try_send(Order::Picture(app.into(), done)).ok()?;
        tokio::time::timeout(TO_ANSWER, answer).await.ok()?.ok()?
    }

    /// Where rustymix can be started from.
    fn startable(&self) -> Option<PathBuf> {
        self.program.lock().unwrap().clone().filter(|p| p.is_file())
    }

    fn remember(&self, program: PathBuf) {
        let mut known = self.program.lock().unwrap();
        if known.as_ref() == Some(&program) {
            return;
        }
        *known = Some(program);
        if let Err(e) = store::write(&self.file, &Saved { version: VERSION, program: known.clone() }) {
            log::error!("saving rustymix.json: {e}");
        }
    }
}

/// Keeps the connection with rustymix while rustydeck runs.
pub async fn run(app: Arc<App>) {
    let Some(mut orders) = app.mixer.start.lock().unwrap().take() else { return };
    let mut talker = Talker { app, next: 0, waiting: HashMap::new(), pictures: HashMap::new(), watched: (false, false) };
    let mut opened = None;
    let mut left: Option<Instant> = None;
    let mut ordered: Option<Instant> = None;
    loop {
        if let Some((pipe, program)) = platform::rustymix().await {
            if let Some(program) = program.filter(|p| is_rustymix(p)) {
                talker.app.mixer.remember(program);
            }
            talker.talk(pipe, &mut orders).await;
            talker.forget();
            left = Some(Instant::now());
            ordered = None;
        }
        let watched = talker.app.watching.mixer().0;
        // Only looked for while somebody wants to know
        let runs = watched && tokio::task::spawn_blocking(|| platform::running(PROGRAM).is_some()).await.unwrap_or(false);
        opened = opened.filter(|_| runs).or_else(|| runs.then(Instant::now));
        let within = |at: Option<Instant>, time| at.is_some_and(|at| at.elapsed() < time);
        talker.show(without_it(opened.map(|at| at.elapsed()), within(ordered, TO_START), within(left, TO_CLOSE)), None);
        tokio::select! {
            () = tokio::time::sleep(if watched { LOOK } else { LOOK_IDLE }) => {}
            () = talker.app.watching.mixer_moved.notified() => {}
            Some(order) = orders.recv() => match order {
                Order::Do(Wish::Start, done) => {
                    let started = start(talker.app.mixer.startable());
                    if started.is_ok() {
                        ordered = Some(Instant::now());
                    }
                    let _ = done.send(started);
                }
                Order::Do(_, done) => drop(done.send(failed("rustymix is closed"))),
                Order::Picture(_, done) => drop(done.send(None)),
            }
        }
    }
}

/// What is the matter while nobody answers. `running` is for how long it has been open.
fn without_it(running: Option<Duration>, ordered: bool, just_left: bool) -> State {
    match running {
        Some(time) if time >= TO_OPEN && !just_left => State::Old,
        Some(_) if !just_left => State::Starting,
        _ if ordered => State::Starting,
        _ => State::Closed,
    }
}

/// Anything else that plays rustymix is never started.
fn is_rustymix(program: &Path) -> bool {
    program.is_absolute() && program.file_name().is_some_and(|name| name.eq_ignore_ascii_case(PROGRAM))
}

/// Beside the clock, without its window.
fn start(program: Option<PathBuf>) -> Done {
    let Some(program) = program else { return failed("Open it on the PC first") };
    let mut command = std::process::Command::new(&program);
    command.arg("--tray").current_dir(program.parent().unwrap_or(&program));
    command.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    match command.spawn() {
        Ok(_) => {
            log::info!("rustymix was started");
            Ok(())
        }
        Err(e) => {
            log::warn!("starting rustymix: {e}");
            failed("Windows could not start it")
        }
    }
}

/// In words that fit on an iPad.
fn why(reason: Option<&str>) -> &'static str {
    match reason {
        Some("off") => "rustymix keeps others out",
        Some("closing") => "rustymix is closing",
        Some("wheel") => "The wheel on your headset sets this",
        Some("gone") => "This app has closed",
        _ => "rustymix refused it",
    }
}

struct Talker {
    app: Arc<App>,
    /// The number of the next question
    next: u64,
    waiting: HashMap<u64, oneshot::Sender<Done>>,
    pictures: HashMap<String, Vec<oneshot::Sender<Option<Vec<u8>>>>>,
    /// What rustymix was told that the pages show: the levels, and the apps
    watched: (bool, bool),
}

type Reading<P> = Lines<BufReader<ReadHalf<P>>>;

impl Talker {
    fn show(&self, state: State, faders: Option<Faders>) {
        let shown = Shown { state, startable: self.app.mixer.startable().is_some(), faders };
        let mut now = self.app.mixer.now.lock().unwrap();
        if now.shown != shown {
            now.shown = shown;
            drop(now);
            self.app.tell_everyone();
        }
    }

    fn forget(&mut self) {
        // Whoever still waits hears that there will be no answer
        self.waiting.clear();
        self.pictures.clear();
        self.watched = (false, false);
        let mut now = self.app.mixer.now.lock().unwrap();
        *now = Now { shown: std::mem::take(&mut now.shown), ..Now::default() };
    }

    /// Until rustymix closes.
    async fn talk<P: AsyncRead + AsyncWrite>(&mut self, pipe: P, orders: &mut mpsc::Receiver<Order>) {
        let (read, mut write) = tokio::io::split(pipe);
        let mut lines: Reading<P> = BufReader::new(read).lines();
        let hello = tokio::time::timeout(TO_ANSWER, lines.next_line()).await;
        let Ok(Ok(Some(hello))) = hello else { return };
        let Ok(Said::Hello { version, link }) = serde_json::from_str(&hello) else {
            log::warn!("something else answers in rustymix's place");
            return;
        };
        log::info!("rustymix {version} answers");
        let known = link == LINK;
        if !known {
            self.show(State::Newer, None);
        }
        loop {
            let wanted = self.app.watching.mixer();
            if known && wanted != self.watched {
                let question = json!({ "type": "watch", "levels": wanted.0, "apps": wanted.1 });
                if self.say(&mut write, &question).await.is_err() {
                    break;
                }
                self.watched = wanted;
                self.look_away(wanted);
            }
            tokio::select! {
                line = lines.next_line() => match line {
                    Ok(Some(line)) if known => self.hear(&line),
                    Ok(Some(_)) => {}
                    _ => break,
                },
                Some(order) = orders.recv() => if !known {
                    if let Order::Do(_, done) = order {
                        let _ = done.send(failed("Your rustydeck is too old"));
                    }
                } else if self.pass_on(&mut write, order).await.is_err() {
                    break;
                },
                () = self.app.watching.mixer_moved.notified() => {}
            }
        }
        log::info!("rustymix is gone");
    }

    /// Nothing of what nobody looks at is kept.
    fn look_away(&self, (levels, apps): (bool, bool)) {
        let mut now = self.app.mixer.now.lock().unwrap();
        if !levels {
            now.levels = Levels::default();
        }
        if !apps {
            now.apps.clear();
            now.pictures.clear();
        }
    }

    async fn say<P: AsyncWrite>(&self, write: &mut WriteHalf<P>, what: &Value) -> std::io::Result<()> {
        write.write_all(format!("{what}\n").as_bytes()).await?;
        write.flush().await
    }

    async fn pass_on<P: AsyncWrite>(&mut self, write: &mut WriteHalf<P>, order: Order) -> std::io::Result<()> {
        match order {
            Order::Do(wish, done) => {
                let Some(mut question) = wish.question() else {
                    // It is open already
                    let _ = done.send(Ok(()));
                    return Ok(());
                };
                self.next += 1;
                question["n"] = self.next.into();
                // Nobody waits for these any more
                self.waiting.retain(|_, done| !done.is_closed());
                self.waiting.insert(self.next, done);
                self.say(write, &question).await
            }
            Order::Picture(app, done) => {
                let question = json!({ "type": "icon", "app": app });
                let all = self.pictures.entry(app).or_default();
                all.push(done);
                if all.len() > 1 { Ok(()) } else { self.say(write, &question).await }
            }
        }
    }

    fn hear(&mut self, line: &str) {
        let said = match serde_json::from_str(line) {
            Ok(said) => said,
            Err(e) => {
                // Only what kind of mistake it is: the line could name an app
                log::warn!("rustymix said something unexpected: {:?} at {}", e.classify(), e.column());
                return;
            }
        };
        let mixer = &self.app.mixer;
        match said {
            Said::Hello { .. } => {}
            Said::Mixer { is } => {
                if is.is_none() {
                    self.look_away((false, false));
                }
                self.show(if is.is_some() { State::Ready } else { State::Off }, is);
            }
            Said::Levels { is } => {
                mixer.now.lock().unwrap().levels = is;
                self.app.tell_everyone();
            }
            Said::Apps { is } => {
                // It may have been sent just before nobody looked any more
                if self.watched.1 {
                    mixer.now.lock().unwrap().apps = is;
                    self.app.tell_everyone();
                }
            }
            Said::Icon { app, side, bgra } => {
                let png = bgra.and_then(|pixels| picture(side, BASE64_STANDARD.decode(pixels).ok()?));
                if let Some(png) = png.as_ref().filter(|_| self.watched.1) {
                    mixer.now.lock().unwrap().pictures.insert(app.clone(), png.clone());
                }
                for waits in self.pictures.remove(&app).into_iter().flatten() {
                    let _ = waits.send(png.clone());
                }
            }
            Said::Done { n, ok, reason } => {
                if let Some(done) = self.waiting.remove(&n) {
                    let _ = done.send(if ok { Ok(()) } else { failed(why(reason.as_deref())) });
                }
            }
        }
    }
}

/// From blue, green, red and alpha.
fn picture(side: u32, mut pixels: Vec<u8>) -> Option<Vec<u8>> {
    if !(1..=256).contains(&side) || pixels.len() != side as usize * side as usize * 4 {
        return None;
    }
    pixels.as_chunks_mut::<4>().0.iter_mut().for_each(|p| p.swap(0, 2));
    pictures::png(side, side, &pixels).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::test_folder;

    #[test]
    fn what_helps_depends_on_what_is_the_matter() {
        let seconds = Duration::from_secs;
        assert_eq!(without_it(None, false, false), State::Closed);
        assert_eq!(without_it(None, true, false), State::Starting, "it was just started from the iPad");
        assert_eq!(without_it(Some(seconds(1)), false, false), State::Starting);
        assert_eq!(without_it(Some(seconds(9)), false, false), State::Old);
        assert_eq!(without_it(Some(seconds(9)), true, false), State::Old);
        assert_eq!(without_it(Some(seconds(1)), false, true), State::Closed, "it gives the apps their volumes back");
    }

    #[test]
    fn only_rustymix_itself_is_remembered_and_started() {
        let folder = test_folder("rustymix");
        let (real, file) = (folder.join("RustyMix.exe"), folder.join("rustymix.json"));
        assert!(is_rustymix(&real));
        assert!(!is_rustymix(&folder.join("other.exe")) && !is_rustymix(Path::new("rustymix.exe")));
        let mixer = Mixer::load(file.clone());
        mixer.remember(real.clone());
        assert_eq!(mixer.startable(), None, "it is not there any more");
        std::fs::write(&real, "").unwrap();
        assert_eq!(Mixer::load(file.clone()).startable(), Some(real));
        std::fs::write(&file, "{ not json").unwrap();
        assert_eq!(Mixer::load(file).startable(), None);
        assert!(start(None).is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_locked_pc_only_lets_the_knobs_turn() {
        let read = |text: &str| serde_json::from_str::<Wish>(text).unwrap();
        for knob in [
            r#"{"do":"volume","channel":"mic","level":0.5}"#,
            r#"{"do":"mute","channel":"master","on":true}"#,
            r#"{"do":"balance","to":-1}"#,
        ] {
            assert!(read(knob).works_while_locked());
        }
        assert!(!read(r#"{"do":"move","app":"a.exe","to":"aux"}"#).works_while_locked());
        assert!(!read(r#"{"do":"start"}"#).works_while_locked());
        assert!(serde_json::from_str::<Wish>(r#"{"do":"quit"}"#).is_err());
        let question = read(r#"{"do":"volume","channel":"aux","level":9}"#).question().unwrap();
        assert_eq!(question, json!({ "type": "set", "channel": "aux", "volume": 1.0 }));
    }

    #[test]
    fn a_picture_keeps_its_colours() {
        let png = picture(1, vec![1, 2, 3, 255]).unwrap();
        let mut reader = png::Decoder::new(std::io::Cursor::new(png)).read_info().unwrap();
        let mut pixels = vec![0; reader.output_buffer_size().unwrap()];
        reader.next_frame(&mut pixels).unwrap();
        assert_eq!(pixels, [3, 2, 1, 255]);
        assert!(picture(2, vec![0; 4]).is_none() && picture(100_000, vec![]).is_none());
    }
}
