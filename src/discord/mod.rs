//! Discord's voice call, through the connection that Discord offers to programs on the same PC.
//!
//! The keys that Discord gives stay here: they are never logged, and no page gets them. Who is in the call goes only to paired iPads
//! and to the window on the PC.

mod call;
mod link;
mod web;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::prelude::{BASE64_STANDARD, BASE64_URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, oneshot};

use crate::actions::{Done, Failure, failed};
use crate::state::App;
use crate::{platform, store};
use call::{Call, LOUDEST, is_id};
use link::{Link, PATIENCE, Trouble};

/// The last one only tells whether the owner shares the screen. Everything else works without it.
const ALLOWED: [&str; 4] = ["rpc", "rpc.voice.read", "rpc.voice.write", "rpc.screenshare.read"];
/// Nobody goes there. Discord only wants the same address as on its page about the application.
const BACK: &str = "http://127.0.0.1/callback";
const EVERYWHERE: [&str; 3] = ["VOICE_CHANNEL_SELECT", "VOICE_SETTINGS_UPDATE", "SCREENSHARE_STATE_UPDATE"];
const IN_A_CALL: [&str; 5] = ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP"];

/// How long the owner has for the question in Discord
const TO_SAY_YES: Duration = Duration::from_secs(300);
const TO_JOIN: Duration = Duration::from_secs(20);
/// Discord may be closed, or still opening
const TRY_AGAIN: Duration = Duration::from_secs(3);
const AFTER_A_REFUSAL: Duration = Duration::from_secs(60);
const LOOK_AT_KEYS_EVERY: Duration = Duration::from_secs(3600);
/// A key works for 7 days. The next one comes early, so that a few days without internet do no harm.
const NEXT_KEYS_BEFORE: u64 = 4 * 24 * 3600;
const MOST_WAITING: usize = 32;
const MOST_FACES: usize = 200;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// The owner hasn't connected it
    #[default]
    Off,
    /// Discord shows its question
    Asking,
    Closed,
    Ready,
}

/// What a voice tile shows.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Voice {
    pub state: State,
    muted: bool,
    deaf: bool,
    call: Option<Call>,
    /// Where Join goes
    last: Option<Last>,
}

/// The last voice channel in a server. Never a private call: joining one could ring.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Last {
    channel: String,
    title: String,
    server: String,
}

/// What an iPad may ask for.
#[derive(Debug, Deserialize)]
#[serde(tag = "do", rename_all = "lowercase")]
pub enum Wish {
    Mute { on: bool },
    Deafen { on: bool },
    Leave,
    Join,
    Loud { person: String, volume: u16 },
}

enum Order {
    Connect(String),
    Forget,
    Do(Wish, oneshot::Sender<Done>),
}

pub struct Discord {
    file: PathBuf,
    voice: Mutex<Voice>,
    setup: Mutex<Setup>,
    faces: Mutex<HashMap<String, Vec<u8>>>,
    orders: mpsc::Sender<Order>,
    /// Until `run` takes it
    start: Mutex<Option<(Saved, mpsc::Receiver<Order>)>>,
}

/// For the window on the PC.
#[derive(Clone, Default, Serialize)]
pub struct Setup {
    application: String,
    /// Why it isn't connected, in words for the owner
    problem: Option<String>,
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
    version: u32,
    application: String,
    /// `Keys`, locked so that only this Windows account can read them
    keys: Option<String>,
    last: Option<Last>,
}

const VERSION: u32 = 1;

#[derive(Serialize, Deserialize)]
struct Keys {
    access: String,
    refresh: String,
    /// In seconds since 1970
    ends: u64,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs()
}

impl Discord {
    /// Also gives a message for the owner if the file could not be used.
    pub fn load(file: PathBuf) -> (Discord, Option<String>) {
        let good = |saved: &Saved| if saved.version == VERSION { Ok(()) } else { Err(format!("version {} is not known", saved.version)) };
        let read = store::read(&file, good);
        let problem = read.as_ref().err().map(|why| format!("{why} Connect Discord again, in the settings."));
        let saved: Saved = read.ok().flatten().unwrap_or_default();
        let (orders, todo) = mpsc::channel(MOST_WAITING);
        let discord = Discord {
            file,
            voice: Mutex::default(),
            setup: Mutex::new(Setup { application: saved.application.clone(), problem: None }),
            faces: Mutex::default(),
            orders,
            start: Mutex::new(Some((saved, todo))),
        };
        (discord, problem)
    }

    pub fn voice(&self) -> Voice {
        self.voice.lock().unwrap().clone()
    }

    pub fn setup(&self) -> Value {
        let setup = self.setup.lock().unwrap().clone();
        json!({ "state": self.voice().state, "application": setup.application, "problem": setup.problem })
    }

    /// Shows the question in Discord. How it goes is in `setup`.
    pub fn connect(&self, application: &str) -> Result<(), String> {
        if !is_id(application) {
            return Err("An Application ID is a number with 17 to 20 digits. Copy it from Discord's page about your application.".into());
        }
        self.orders.try_send(Order::Connect(application.into())).map_err(|_| "rustydeck is still busy with Discord. Try again.".into())
    }

    pub fn forget(&self) -> Result<(), String> {
        self.orders.try_send(Order::Forget).map_err(|_| "rustydeck is still busy with Discord. Try again.".into())
    }

    pub async fn wish(&self, wish: Wish) -> Done {
        let (done, answer) = oneshot::channel();
        if self.orders.try_send(Order::Do(wish, done)).is_err() {
            return failed("Still busy");
        }
        answer.await.unwrap_or_else(|_| failed("Discord did not answer"))
    }

    /// The picture of somebody who is in the call just now. Nobody can make the PC fetch anything else.
    pub fn face(&self, face: &str) -> Option<Vec<u8>> {
        if let Some(known) = self.faces.lock().unwrap().get(face) {
            return Some(known.clone());
        }
        let here = self.voice.lock().unwrap().call.as_ref().is_some_and(|c| c.people.iter().any(|p| p.face.as_deref() == Some(face)));
        let bytes = here.then(|| web::face(face)).flatten()?;
        let mut faces = self.faces.lock().unwrap();
        if faces.len() >= MOST_FACES {
            faces.clear();
        }
        faces.insert(face.into(), bytes.clone());
        Some(bytes)
    }
}

/// Keeps the connection with Discord while rustydeck runs.
pub async fn run(app: Arc<App>) {
    let Some((saved, mut orders)) = app.discord.start.lock().unwrap().take() else { return };
    let keys = saved.keys.as_deref().and_then(open_keys);
    if saved.keys.is_some() && keys.is_none() {
        app.discord.setup.lock().unwrap().problem = Some("Discord's keys can't be read on this PC. Connect it again.".into());
    }
    let mut talker = Talker { saved, keys, app, me: String::new(), call: None, muted: false, deaf: false, live: false };
    let mut order = None;
    loop {
        let mut wait = TRY_AGAIN;
        order = match order.take() {
            Some(Order::Connect(application)) => {
                let next = talker.connect(application, &mut orders).await;
                if next.is_none() && talker.keys.is_some() {
                    continue;
                }
                next
            }
            Some(Order::Forget) => {
                talker.forget().await;
                None
            }
            Some(Order::Do(_, done)) => {
                let _ = done.send(failed(if talker.keys.is_some() { "Discord is not open" } else { "Discord is not connected" }));
                None
            }
            None if talker.keys.is_some() => match talker.talk(&mut orders).await {
                Ok(order) => Some(order),
                Err(why) => {
                    // Only the key was refused, and asking again at once won't help. Discord's own words could name somebody
                    if let Trouble::Refused { code, .. } = why {
                        log::warn!("Discord refused the key: {code}");
                        wait = AFTER_A_REFUSAL;
                    }
                    None
                }
            },
            None => None,
        };
        if order.is_some() {
            continue;
        }
        talker.call = None;
        talker.live = false;
        talker.show(if talker.keys.is_some() { State::Closed } else { State::Off });
        order = match talker.keys {
            Some(_) => tokio::time::timeout(wait, orders.recv()).await.ok().flatten(),
            None => orders.recv().await,
        };
    }
}

fn open_keys(locked: &str) -> Option<Keys> {
    serde_json::from_slice(&platform::unseal(&BASE64_STANDARD.decode(locked).ok()?)?).ok()
}

/// Why there are no new keys.
enum NoKeys {
    NoInternet,
    /// In Discord's words
    Refused(String),
}

struct Talker {
    app: Arc<App>,
    saved: Saved,
    keys: Option<Keys>,
    me: String,
    call: Option<Call>,
    muted: bool,
    deaf: bool,
    /// The owner shares the screen
    live: bool,
}

impl Talker {
    fn show(&self, state: State) {
        let call = self.call.as_ref().filter(|_| state == State::Ready).map(|c| c.shown(self.muted, self.deaf, self.live));
        let voice = Voice { state, muted: self.muted || self.deaf, deaf: self.deaf, call, last: self.saved.last.clone() };
        let mut shown = self.app.discord.voice.lock().unwrap();
        if *shown != voice {
            *shown = voice;
            drop(shown);
            self.app.tell_everyone();
        }
    }

    fn save(&mut self) {
        let locked = self.keys.as_ref().and_then(|k| platform::seal(&serde_json::to_vec(k).ok()?)).map(|k| BASE64_STANDARD.encode(k));
        if self.keys.is_some() && locked.is_none() {
            log::error!("Windows could not lock Discord's keys, so they are not saved");
        }
        self.saved.version = VERSION;
        self.saved.keys = locked;
        if let Err(e) = store::write(&self.app.discord.file, &self.saved) {
            log::error!("saving discord.json: {e}");
        }
    }

    // ---- keys

    /// Asks the owner in Discord. Another order from the owner ends the waiting, and is given back.
    async fn connect(&mut self, application: String, orders: &mut mpsc::Receiver<Order>) -> Option<Order> {
        *self.app.discord.setup.lock().unwrap() = Setup { application: application.clone(), problem: None };
        self.call = None;
        self.show(State::Asking);
        let mut asking = Box::pin(ask_for_keys(&application));
        let found = loop {
            tokio::select! {
                found = &mut asking => break found,
                Some(order) = orders.recv() => match order {
                    Order::Do(_, done) => drop(done.send(failed("Discord is not connected"))),
                    other => return Some(other),
                }
            }
        };
        drop(asking);
        match found {
            Ok(keys) => {
                self.saved.application = application;
                self.keys = Some(keys);
                self.save();
                log::info!("Discord is connected");
            }
            Err(why) => self.app.discord.setup.lock().unwrap().problem = Some(why),
        }
        None
    }

    /// Gets the next keys. Without internet, the old ones stay. If Discord refuses, the owner has to connect it again.
    async fn next_keys(&mut self) -> bool {
        let Some(keys) = &self.keys else { return false };
        let form = [("grant_type", "refresh_token"), ("refresh_token", keys.refresh.as_str())];
        match get_keys(&self.saved.application, &form).await {
            Ok(keys) => {
                self.keys = Some(keys);
                self.save();
                true
            }
            Err(NoKeys::NoInternet) => false,
            Err(NoKeys::Refused(why)) => {
                log::warn!("Discord gives no more keys: {why}");
                self.keys = None;
                self.save();
                self.app.discord.setup.lock().unwrap().problem = Some("Discord has ended the connection. Connect it again.".into());
                false
            }
        }
    }

    fn keys_end_soon(&self) -> bool {
        self.keys.as_ref().is_some_and(|k| k.ends < now() + NEXT_KEYS_BEFORE)
    }

    async fn forget(&mut self) {
        self.app.discord.setup.lock().unwrap().problem = None;
        self.saved.last = None;
        let keys = self.keys.take();
        self.save();
        self.app.discord.faces.lock().unwrap().clear();
        self.show(State::Off);
        if let Some(keys) = keys {
            let application = self.saved.application.clone();
            let thrown = beside(move || web::post("oauth2/token/revoke", &[("token", &keys.access), ("client_id", &application)])).await;
            log::info!("Discord is disconnected, and its key is {}", if thrown.is_some_and(|t| t.0 == 200) { "void" } else { "deleted" });
        }
    }

    // ---- talking with Discord

    /// Until Discord closes, or the owner wants something else.
    async fn talk(&mut self, orders: &mut mpsc::Receiver<Order>) -> Result<Order, Trouble> {
        let pipe = platform::discord().await.ok_or(Trouble::Lost)?;
        let over = |_| Trouble::Lost;
        let mut link = Link::open(pipe, &self.saved.application).await.map_err(over)?;
        if self.keys_end_soon() {
            self.next_keys().await;
        }
        self.sign_in(&mut link).await?;
        for event in EVERYWHERE {
            tolerate(link.ask("SUBSCRIBE", Some(event), json!({}), PATIENCE).await)?;
        }
        let settings = tolerate(link.ask("GET_VOICE_SETTINGS", None, json!({}), PATIENCE).await)?;
        self.hear_settings(&settings);
        let here = tolerate(link.ask("GET_SELECTED_VOICE_CHANNEL", None, json!({}), PATIENCE).await)?;
        self.go_to(&mut link, here["id"].as_str(), None).await?;
        log::info!("Discord answers");
        let mut look = tokio::time::interval(LOOK_AT_KEYS_EVERY);
        loop {
            self.show(State::Ready);
            tokio::select! {
                // Discord may also say goodbye when it closes
                event = link.event() => self.hear(&mut link, &event.map_err(over)?).await?,
                Some(order) = orders.recv() => match order {
                    Order::Do(wish, done) => {
                        let _ = done.send(self.grant(&mut link, wish).await);
                    }
                    other => return Ok(other),
                },
                // Not with a new connection: Discord takes back what rustydeck changed, such as being muted, when the old one ends
                _ = look.tick() => if self.keys_end_soon() {
                    self.next_keys().await;
                }
            }
        }
    }

    async fn sign_in(&mut self, link: &mut Link) -> Result<(), Trouble> {
        let mut again = true;
        loop {
            let access = &self.keys.as_ref().ok_or(Trouble::Lost)?.access;
            match link.ask("AUTHENTICATE", None, json!({ "access_token": access }), PATIENCE).await {
                Ok(answer) => {
                    self.me = answer["user"]["id"].as_str().unwrap_or_default().into();
                    return Ok(());
                }
                // The key may have ended while the PC was off
                Err(Trouble::Refused { .. }) if again && self.next_keys().await => again = false,
                Err(why) => return Err(why),
            }
        }
    }

    /// Into a call, into another one, or out of it.
    async fn go_to(&mut self, link: &mut Link, channel: Option<&str>, since: Option<u64>) -> Result<(), Trouble> {
        self.live = false;
        if let Some(old) = self.call.take() {
            for event in IN_A_CALL {
                tolerate(link.ask("UNSUBSCRIBE", Some(event), json!({ "channel_id": old.channel }), PATIENCE).await)?;
            }
            link.forget(|event| IN_A_CALL.contains(&event));
        }
        let Some(id) = channel else { return Ok(()) };
        // First this, so that nobody is missed who comes meanwhile
        for event in IN_A_CALL {
            tolerate(link.ask("SUBSCRIBE", Some(event), json!({ "channel_id": id }), PATIENCE).await)?;
        }
        let found = tolerate(link.ask("GET_CHANNEL", None, json!({ "channel_id": id }), PATIENCE).await)?;
        let mut server = String::new();
        if let Some(guild) = found["guild_id"].as_str() {
            let guild = tolerate(link.ask("GET_GUILD", None, json!({ "guild_id": guild }), PATIENCE).await)?;
            server = guild["name"].as_str().unwrap_or("A server").into();
        }
        let call = Call::read(id, &found, server, &self.me, since);
        if found["guild_id"].is_string() {
            let last = Some(Last { channel: id.into(), title: call.title.clone(), server: call.server.clone() });
            if self.saved.last != last {
                self.saved.last = last;
                self.save();
            }
        }
        self.call = Some(call);
        Ok(())
    }

    fn hear_settings(&mut self, settings: &Value) {
        self.muted = settings["mute"].as_bool().unwrap_or(self.muted);
        self.deaf = settings["deaf"].as_bool().unwrap_or(self.deaf);
    }

    /// Something happened in Discord.
    async fn hear(&mut self, link: &mut Link, event: &Value) -> Result<(), Trouble> {
        let data = &event["data"];
        match event["evt"].as_str().unwrap_or_default() {
            "VOICE_CHANNEL_SELECT" => {
                let to = data["channel_id"].as_str();
                // Discord also says this about the same call, when somebody shares the screen
                if to != self.call.as_ref().map(|c| c.channel.as_str()) {
                    self.go_to(link, to, Some(now())).await?;
                }
            }
            "VOICE_SETTINGS_UPDATE" => self.hear_settings(data),
            "SCREENSHARE_STATE_UPDATE" => self.live = data["active"] == true,
            "ERROR" => log::info!("Discord refused a change: {}", data["code"]),
            kind => {
                let Some(call) = &mut self.call else { return Ok(()) };
                match kind {
                    "VOICE_STATE_CREATE" | "VOICE_STATE_UPDATE" => call.put(data, &self.me),
                    "VOICE_STATE_DELETE" => call.remove(data),
                    "SPEAKING_START" => call.talks(&data["user_id"], true),
                    "SPEAKING_STOP" => call.talks(&data["user_id"], false),
                    _ => {}
                }
            }
        }
        Ok(())
    }

    /// Does what an iPad asks for.
    async fn grant(&mut self, link: &mut Link, wish: Wish) -> Done {
        let settings = match wish {
            Wish::Mute { on: true } => json!({ "mute": true }),
            // As Discord does it: who wants to speak also wants to hear
            Wish::Mute { on: false } if self.deaf => json!({ "mute": false, "deaf": false }),
            Wish::Mute { on: false } => json!({ "mute": false }),
            Wish::Deafen { on } => json!({ "deaf": on }),
            Wish::Leave => {
                link.ask("SELECT_VOICE_CHANNEL", None, json!({ "channel_id": null }), PATIENCE).await.map_err(not_done)?;
                return self.go_to(link, None, None).await.map_err(not_done);
            }
            Wish::Join => {
                if self.call.is_some() {
                    return failed("You are in a call already");
                }
                let Some(last) = self.saved.last.clone() else { return failed("There is no last channel") };
                link.ask("SELECT_VOICE_CHANNEL", None, json!({ "channel_id": last.channel }), TO_JOIN).await.map_err(not_done)?;
                return self.go_to(link, Some(&last.channel), Some(now())).await.map_err(not_done);
            }
            Wish::Loud { person, volume } => {
                let Some(other) = self.call.as_mut().and_then(|c| c.other(&person)) else { return failed("They are not in the call") };
                other.volume = volume.min(LOUDEST);
                // While a finger moves, there are many of these
                let sent = link.tell("SET_USER_VOICE_SETTINGS", None, json!({ "user_id": person, "volume": other.volume }));
                return sent.map(|_| ()).map_err(not_done);
            }
        };
        let now = link.ask("SET_VOICE_SETTINGS", None, settings, PATIENCE).await.map_err(not_done)?;
        self.hear_settings(&now);
        Ok(())
    }
}

/// A refusal leaves something out, and the rest still works. Only a lost connection ends it all.
fn tolerate(answer: Result<Value, Trouble>) -> Result<Value, Trouble> {
    match answer {
        Err(Trouble::Refused { code, .. }) => {
            log::info!("Discord refused a question: {code}");
            Ok(Value::Null)
        }
        other => other,
    }
}

fn not_done(why: Trouble) -> Failure {
    match why {
        Trouble::Lost => Failure { reason: "Discord did not answer".into(), more: None },
        Trouble::Refused { message, .. } => Failure { reason: "Discord refused it".into(), more: Some(format!("Discord says: {message}")) },
    }
}

async fn beside<T: Send + 'static>(work: impl FnOnce() -> Option<T> + Send + 'static) -> Option<T> {
    tokio::task::spawn_blocking(work).await.ok().flatten()
}

async fn ask_for_keys(application: &str) -> Result<Keys, String> {
    let silent = || String::from("Discord does not answer. Quit Discord from its icon by the clock, open it again, and try again.");
    let pipe = platform::discord().await.ok_or("Open Discord on this PC first, and try again.")?;
    let mut link = Link::open(pipe, application).await.map_err(|why| match why {
        Trouble::Refused { .. } => "Discord doesn't know this Application ID. Copy it again.".into(),
        Trouble::Lost => silent(),
    })?;
    let verifier = BASE64_URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>());
    let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier));
    let mut allowed = ALLOWED.to_vec();
    let code = loop {
        let args = json!({ "client_id": application, "scopes": allowed, "code_challenge": challenge, "code_challenge_method": "S256" });
        match link.ask("AUTHORIZE", None, args, TO_SAY_YES).await {
            Ok(answer) => break answer["code"].as_str().unwrap_or_default().to_owned(),
            // Discord may stop offering the last one
            Err(Trouble::Refused { message, .. }) if message.contains("invalid_scope") && allowed.len() == ALLOWED.len() => {
                allowed.pop();
            }
            Err(Trouble::Refused { message, .. }) if message.contains("invalid_scope") => {
                return Err("Discord doesn't allow this for you yet. On Discord's page about your application, add yourself under App \
                            Testers, accept the invitation, and try again."
                    .into());
            }
            Err(Trouble::Refused { message, .. }) => return Err(format!("Discord gave no access: {message}")),
            Err(Trouble::Lost) => return Err(silent()),
        }
    };
    let form = [("grant_type", "authorization_code"), ("code", &code), ("redirect_uri", BACK), ("code_verifier", &verifier)];
    get_keys(application, &form).await.map_err(|why| match why {
        NoKeys::NoInternet => "discord.com can't be reached. Look at the PC's internet connection, and try again.".into(),
        NoKeys::Refused(why) if why == "invalid_client" => {
            "On Discord's page about your application, under OAuth2, turn on Public Client and save. Then try again.".into()
        }
        NoKeys::Refused(why) => {
            format!("Discord gave no key ({why}). On its page about your application, under OAuth2, there must be the redirect {BACK}")
        }
    })
}

async fn get_keys(application: &str, form: &[(&str, &str)]) -> Result<Keys, NoKeys> {
    let mut form: Vec<(String, String)> = form.iter().map(|(n, v)| (n.to_string(), v.to_string())).collect();
    form.push(("client_id".into(), application.into()));
    let sent = move || web::post("oauth2/token", &form.iter().map(|(n, v)| (n.as_str(), v.as_str())).collect::<Vec<_>>());
    let (status, answer) = beside(sent).await.ok_or(NoKeys::NoInternet)?;
    let text = |name: &str| answer[name].as_str().map(str::to_owned);
    if let (200, Some(access), Some(refresh)) = (status, text("access_token"), text("refresh_token")) {
        return Ok(Keys { access, refresh, ends: now() + answer["expires_in"].as_u64().unwrap_or(0) });
    }
    log::warn!("discord.com answered {status}");
    // Only Discord's own no is a no. A hotel's Wi-Fi also answers something
    Err(text("error").filter(|_| (400..500).contains(&status) && status != 429).map_or(NoKeys::NoInternet, NoKeys::Refused))
}
