//! The live connection with an iPad, and with the editor in the PC's own browser.
//! An iPad has to show its key first. Nothing else gets an answer before that.

use std::sync::Arc;
use std::time::Duration;

use axum::extract::State;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::mpsc;

use crate::actions::{Done, Failure, Volume, failed};
use crate::deck::Changes;
use crate::discord::{Voice, Wish};
use crate::media::Command;
use crate::mixer;
use crate::platform;
use crate::state::App;
use crate::watching::{Wanted, Watcher};

/// Close a connection that has been silent for this long. The pages say something every second.
const SILENCE: Duration = Duration::from_secs(15);
const TO_SAY_HELLO: Duration = Duration::from_secs(5);
/// Enough for 20 full pages with everything that they do
const LONGEST_MESSAGE: usize = 4 * 1024 * 1024;
const LONGEST_HELLO: usize = 1024;
const MOST_RUNNING: usize = 8;

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum FromPage {
    Hello {
        key: String,
    },
    Ping {
        n: u32,
    },
    Run {
        n: u32,
        action: String,
        confirmed: bool,
    },
    Volume {
        level: f32,
    },
    /// For the call in Discord
    Voice {
        n: u32,
        wish: Wish,
    },
    /// For rustymix
    Mix {
        n: u32,
        wish: mixer::Wish,
    },
    /// What the page shows right now
    Watch(Wanted),
    Media {
        n: u32,
        #[serde(flatten)]
        command: Command,
    },
    /// Only the PC's own browser may do this
    Save(Changes),
}

#[derive(Serialize)]
struct Ran {
    r#type: &'static str,
    n: u32,
    ok: bool,
    #[serde(flatten)]
    failure: Option<Failure>,
}

/// Who is at the other end.
enum Who {
    /// An iPad, by its ID
    Ipad(String),
    /// The editor in the PC's own browser. Only this one may edit. It never runs anything: the keys would go to the browser.
    Pc,
}

impl Who {
    fn may_be_here(&self, app: &App) -> bool {
        match self {
            Who::Ipad(id) => app.devices.is_paired(id),
            Who::Pc => true,
        }
    }

    fn edits(&self) -> bool {
        matches!(self, Who::Pc)
    }
}

pub async fn live(State(app): State<Arc<App>>, upgrade: WebSocketUpgrade) -> Response {
    if app.waiting.available_permits() == 0 {
        return (StatusCode::SERVICE_UNAVAILABLE, "Too many connections").into_response();
    }
    upgrade.max_message_size(LONGEST_MESSAGE).on_upgrade(move |mut socket| async move {
        let Some(device) = hello(&app, &mut socket).await else { return };
        if let Ok(_place) = app.connections.try_acquire() {
            app.tell_everyone();
            talk(&app, &mut socket, &Who::Ipad(device.clone())).await;
        }
        app.devices.left(&device);
    })
}

/// The router lets only the PC itself come here.
pub async fn on_the_pc(State(app): State<Arc<App>>, upgrade: WebSocketUpgrade) -> Response {
    upgrade.max_message_size(LONGEST_MESSAGE).on_upgrade(move |mut socket| async move {
        if let Ok(_place) = app.connections.try_acquire() {
            talk(&app, &mut socket, &Who::Pc).await;
        }
    })
}

/// Lets a paired iPad in, and gives its ID.
async fn hello(app: &App, socket: &mut WebSocket) -> Option<String> {
    let _place = app.waiting.try_acquire().ok()?;
    let first = tokio::time::timeout(TO_SAY_HELLO, socket.recv()).await.ok()??.ok()?;
    let text = first.to_text().ok().filter(|t| t.len() <= LONGEST_HELLO)?;
    let Ok(FromPage::Hello { key }) = serde_json::from_str(text) else { return None };
    let device = app.devices.enter(&key);
    if device.is_none() {
        log::warn!("refused a device that is not paired");
        let _ = say(socket, &json!({ "type": "unpaired" })).await;
    }
    device
}

/// What this iPad has been told, to send only what is new.
#[derive(Default)]
struct Told {
    deck: u64,
    volume: Option<Option<Volume>>,
    voice: Option<Voice>,
    mix: Option<mixer::Shown>,
    levels: Option<mixer::Levels>,
    apps: Option<Vec<mixer::Sound>>,
    wanted: Wanted,
    stats: u64,
    media: u64,
    /// The number of the program in front, and its page
    front: Option<(u64, Option<String>)>,
}

/// Ends when the iPad leaves, is removed, goes silent or sends nonsense. The page then connects again by itself.
async fn talk(app: &Arc<App>, socket: &mut WebSocket, who: &Who) {
    let mut changed = app.changed.subscribe();
    let mut told = Told::default();
    let watcher: Watcher = app.watching.new_watcher();
    let (ran, mut results) = mpsc::channel::<Ran>(MOST_RUNNING);
    let mut heard = tokio::time::Instant::now();
    let welcome = json!({ "type": "welcome", "version": env!("CARGO_PKG_VERSION") });
    if say(socket, &welcome).await.is_none() || news(app, socket, who, &mut told).await.is_none() {
        return;
    }
    loop {
        let message = tokio::select! {
            message = socket.recv() => message,
            Some(result) = results.recv() => {
                if say(socket, &result).await.is_none() { return }
                continue;
            }
            Ok(()) = changed.changed() => {
                if news(app, socket, who, &mut told).await.is_none() { return }
                continue;
            }
            () = tokio::time::sleep_until(heard + SILENCE) => return,
        };
        let Some(Ok(message)) = message else { return };
        heard = tokio::time::Instant::now();
        let Message::Text(text) = message else { continue };
        // Nothing that was sent before the removal is done after it
        if !who.may_be_here(app) {
            let _ = say(socket, &json!({ "type": "unpaired" })).await;
            return;
        }
        let answer = match serde_json::from_str(&text) {
            Ok(FromPage::Ping { n }) => json!({ "type": "pong", "n": n }),
            Ok(FromPage::Run { n, action, confirmed }) => {
                if let Who::Ipad(_) = who {
                    start(app, n, action, confirmed, &ran);
                }
                continue;
            }
            Ok(FromPage::Voice { n, wish }) => {
                if let Who::Ipad(_) = who {
                    call(app, n, wish, &ran);
                }
                continue;
            }
            Ok(FromPage::Mix { n, wish }) => {
                if let Who::Ipad(_) = who {
                    mix(app, n, wish, &ran);
                }
                continue;
            }
            Ok(FromPage::Volume { level }) => {
                if level.is_finite() {
                    let _ = tokio::task::spawn_blocking(move || platform::set_volume(level.clamp(0.0, 1.0))).await;
                }
                continue;
            }
            Ok(FromPage::Watch(mut wanted)) => {
                // Which apps are open is for paired iPads only
                wanted.apps &= matches!(who, Who::Ipad(_));
                (told.levels, told.apps) = (None, None);
                // What others look at is known already, so this page gets it now
                told.stats = 0;
                told.media = if wanted.media && told.wanted.media { told.media } else { 0 };
                told.wanted = wanted.clone();
                watcher.wants(wanted);
                if news(app, socket, who, &mut told).await.is_none() {
                    return;
                }
                continue;
            }
            Ok(FromPage::Media { n, command }) => {
                if let Who::Ipad(_) = who {
                    play(app, n, command, &ran);
                }
                continue;
            }
            Ok(FromPage::Save(changes)) => match save(app, who, changes) {
                Ok(number) => {
                    // This one has these pages already
                    told.deck = number;
                    app.tell_everyone();
                    json!({ "type": "saved", "ok": true })
                }
                Err(why) => {
                    told.deck = 0;
                    let refused = json!({ "type": "saved", "ok": false, "reason": why });
                    if say(socket, &refused).await.is_none() || news(app, socket, who, &mut told).await.is_none() {
                        return;
                    }
                    continue;
                }
            },
            Ok(FromPage::Hello { .. }) => continue,
            Err(e) => {
                // Only the kind and place of the mistake: the message itself may hold anything
                log::warn!("a page sent something unexpected: {:?} at {}", e.classify(), e.column());
                return;
            }
        };
        if say(socket, &answer).await.is_none() {
            return;
        }
    }
}

fn save(app: &App, who: &Who, changes: Changes) -> Result<u64, String> {
    if !who.edits() {
        return Err("The deck can only be changed on the PC.".into());
    }
    app.deck.save(changes).map_err(|why| {
        log::warn!("refused changed pages: {why}");
        format!("This could not be saved: {why}.")
    })
}

/// Runs an action beside the connection, and sends how it went.
fn start(app: &Arc<App>, n: u32, id: String, confirmed: bool, results: &mpsc::Sender<Ran>) {
    // Holding a place now means that the answer always fits. More at once is no human's finger.
    let Ok(place) = results.clone().try_reserve_owned() else { return };
    let app = app.clone();
    tokio::spawn(async move {
        let done = match app.deck.action(&id) {
            None => failed("This action is gone"),
            Some(action) if action.needs_a_yes() && !confirmed => failed("Not confirmed"),
            Some(action) => run(&app, action).await,
        };
        if let Err(why) = &done {
            log::info!("action {id}: {}", why.reason);
        }
        place.send(Ran { r#type: "ran", n, ok: done.is_ok(), failure: done.err() });
    });
}

/// The same for what an iPad asks of Discord.
fn call(app: &Arc<App>, n: u32, wish: Wish, results: &mpsc::Sender<Ran>) {
    let Ok(place) = results.clone().try_reserve_owned() else { return };
    let app = app.clone();
    tokio::spawn(async move {
        let done = match platform::locked() {
            Some(why) => failed(why),
            None => app.discord.wish(wish).await,
        };
        place.send(Ran { r#type: "ran", n, ok: done.is_ok(), failure: done.err() });
    });
}

/// And of rustymix. Its volumes work while Windows is locked too.
fn mix(app: &Arc<App>, n: u32, wish: mixer::Wish, results: &mpsc::Sender<Ran>) {
    let Ok(place) = results.clone().try_reserve_owned() else { return };
    let app = app.clone();
    tokio::spawn(async move {
        let done = match platform::locked().filter(|_| !wish.works_while_locked()) {
            Some(why) => failed(why),
            None => app.mixer.wish(wish).await,
        };
        place.send(Ran { r#type: "ran", n, ok: done.is_ok(), failure: done.err() });
    });
}

/// Works while Windows is locked too: these can do nothing but move the music.
fn play(app: &Arc<App>, n: u32, command: Command, results: &mpsc::Sender<Ran>) {
    let Ok(place) = results.clone().try_reserve_owned() else { return };
    let app = app.clone();
    tokio::spawn(async move {
        let done = tokio::task::spawn_blocking(move || {
            let done = platform::play(command);
            app.watching.nudge();
            done
        });
        let done = done.await.unwrap_or_else(|_| failed("rustydeck made a mistake"));
        place.send(Ran { r#type: "ran", n, ok: done.is_ok(), failure: done.err() });
    });
}

async fn run(app: &Arc<App>, action: crate::actions::Action) -> Done {
    let app = app.clone();
    let work = move || {
        let done = action.run();
        app.look_at_volume();
        done
    };
    tokio::task::spawn_blocking(work).await.unwrap_or_else(|_| failed("rustydeck made a mistake"))
}

/// Sends what changed since the last time. `None` if the connection is over.
async fn news(app: &App, socket: &mut WebSocket, who: &Who, told: &mut Told) -> Option<()> {
    if !who.may_be_here(app) {
        let _ = say(socket, &json!({ "type": "unpaired" })).await;
        return None;
    }
    if let Some((number, deck)) = app.deck.newer_than(told.deck, who.edits()) {
        say(socket, &deck).await?;
        told.deck = number;
    }
    let volume = *app.volume.lock().unwrap();
    if told.volume != Some(volume) {
        say(socket, &json!({ "type": "volume", "volume": volume })).await?;
        told.volume = Some(volume);
    }
    let voice = app.discord.voice();
    if told.voice.as_ref() != Some(&voice) {
        say(socket, &json!({ "type": "voice", "voice": voice })).await?;
        told.voice = Some(voice);
    }
    let mix = app.mixer.shown();
    let ready = mix.state == mixer::State::Ready;
    if told.mix.as_ref() != Some(&mix) {
        say(socket, &json!({ "type": "mix", "mix": mix })).await?;
        told.mix = Some(mix);
    }
    if !ready {
        // Then all of it is news again
        (told.levels, told.apps) = (None, None);
    }
    if told.wanted.mixer && ready {
        let levels = app.mixer.levels();
        if told.levels != Some(levels) {
            say(socket, &json!({ "type": "levels", "levels": levels })).await?;
            told.levels = Some(levels);
        }
    }
    if told.wanted.apps && ready {
        let apps = app.mixer.apps();
        if told.apps.as_ref() != Some(&apps) {
            say(socket, &json!({ "type": "apps", "apps": apps })).await?;
            told.apps = Some(apps);
        }
    }
    if !told.wanted.gauges.is_empty() {
        let found = {
            let stats = app.stats.lock().unwrap();
            (stats.number != told.stats).then(|| stats.of(&told.wanted.gauges).map(|readings| (stats.number, readings))).flatten()
        };
        if let Some((number, readings)) = found {
            say(socket, &json!({ "type": "stats", "stats": readings })).await?;
            told.stats = number;
        }
    }
    if told.wanted.media {
        let found = app.media.lock().unwrap().newer_than(told.media);
        if let Some((number, song)) = found {
            say(socket, &json!({ "type": "media", "song": song })).await?;
            told.media = number;
        }
    }
    if let Who::Ipad(_) = who {
        let front = in_front(app);
        if let Some((n, page)) = front.as_ref().filter(|_| told.front != front) {
            say(socket, &json!({ "type": "front", "n": n, "page": page })).await?;
        }
        told.front = front;
    }
    Some(())
}

/// The number of the program in front, and the page that belongs to it.
fn in_front(app: &App) -> Option<(u64, Option<String>)> {
    if !app.deck.is_automatic() {
        return None;
    }
    let (number, program) = {
        let front = app.front.lock().unwrap();
        (front.number, front.program.clone()?)
    };
    Some((number, app.deck.page_for(&program)))
}

async fn say(socket: &mut WebSocket, what: &impl Serialize) -> Option<()> {
    let text = serde_json::to_value(what).map(|v: Value| v.to_string()).ok()?;
    socket.send(Message::Text(text.into())).await.ok()
}
