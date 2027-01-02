//! The second test, step by step: does Discord tell who streams? It changes nothing in Discord.
//! The first one, about everything else, is in the history: commit `10a71f1`.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::time::Duration;

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::mpsc::UnboundedReceiver;

use crate::link::{Link, Pipe, Refused};
use crate::report::{Report, Sign, differences, fields};

/// Nothing is asked for that changes anything
const SCOPES: [&str; 2] = ["rpc", "rpc.voice.read"];
/// Not in Discord's documentation. Found at github.com/discord-userdoccers/discord-userdoccers
const SCREEN: &str = "rpc.screenshare.read";
/// The owner enters the same one at Discord. Nothing ever opens it.
const BACK_TO: &str = "http://127.0.0.1/callback";
const CHOSEN: &str = "VOICE_CHANNEL_SELECT";
/// Also not in the documentation
const SHARING: [&str; 2] = ["SCREENSHARE_STATE_UPDATE", "VIDEO_STATE_UPDATE"];
const IN_A_CALL: [&str; 3] = ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE"];

/// Where Discord is: on this PC, or a pretend one in the tests.
pub trait Place {
    type Pipe: Pipe;
    fn connect(&self) -> impl Future<Output = Option<Self::Pipe>>;
    fn post(&self, path: &str, form: &[(&str, String)]) -> Result<(u16, Value), String>;
}

#[derive(Clone, Copy, PartialEq)]
enum Call {
    Server,
    Private,
}

/// What Discord says about everybody, by the ID of the person.
type Seen = BTreeMap<String, Value>;

pub struct Test<W: Place> {
    place: W,
    lines: UnboundedReceiver<String>,
    pub report: Report,
    second: Duration,
    link: Option<Link<W::Pipe>>,
    application: String,
    me: String,
    /// The last call that Discord said was chosen
    chosen: Option<String>,
    /// Tells the pretend owner that a question is waiting
    #[cfg(test)]
    pub asking: Option<tokio::sync::mpsc::UnboundedSender<()>>,
}

impl<W: Place> Test<W> {
    pub fn new(place: W, lines: UnboundedReceiver<String>, file: Option<PathBuf>, second: Duration) -> Self {
        let report = Report::new(file);
        Self {
            place,
            lines,
            report,
            second,
            link: None,
            application: String::new(),
            me: String::new(),
            chosen: None,
            #[cfg(test)]
            asking: None,
        }
    }

    pub async fn run(&mut self) {
        println!("rustydeck: does Discord tell who streams?\n");
        println!("This only looks. It changes nothing in Discord.");
        println!("The report holds no names, no keys and nothing that anybody says.\n");
        self.report.add(Sign::Note, concat!("rustydeck Discord test, streaming, ", env!("CARGO_PKG_VERSION")));
        loop {
            self.application = self.ask("Paste the Application ID (a right click pastes), then press Enter:").await;
            if (15..=22).contains(&self.application.len()) && self.application.bytes().all(|b| b.is_ascii_digit()) {
                break;
            }
            if self.lines.is_closed() {
                return;
            }
            println!("That isn't it. It is a number with about 19 digits, on the page General Information.");
        }

        self.report.title("Access");
        let Some(mut key) = self.sign_in(&SCOPES).await else {
            self.report.add(Sign::No, "The test stopped here, because there is no access.");
            return;
        };
        if !self.listen_for_sharing().await {
            println!("  Discord wants one more permission for that, so it asks again.");
            if let Some(more) = self.sign_in(&[&SCOPES[..], &[SCREEN]].concat()).await {
                key = more;
                self.listen_for_sharing().await;
            } else if let Some(again) = self.sign_in(&SCOPES).await {
                key = again;
            }
        }
        let done = self.command("SUBSCRIBE", Some(CHOSEN), json!({}), 10).await;
        self.judge(&format!("Hearing about {CHOSEN}"), &done);

        self.round(Call::Server).await;
        self.round(Call::Private).await;

        println!();
        let form = vec![("token", key), ("client_id", self.application.clone())];
        let thrown = matches!(self.place.post("oauth2/token/revoke", &form), Ok((200, _)));
        self.report.check(thrown, "The key of this test is thrown away");
    }

    /// Whether Discord lets this test hear about shared screens.
    async fn listen_for_sharing(&mut self) -> bool {
        let mut heard = false;
        for event in SHARING {
            let done = self.command("SUBSCRIBE", Some(event), json!({}), 10).await;
            self.judge(&format!("Hearing about {event}"), &done);
            heard |= event == SHARING[0] && done.is_ok();
        }
        heard
    }

    /// Waits for a line from the owner. What Discord reports meanwhile is kept.
    pub async fn ask(&mut self, question: &str) -> String {
        println!("\n> {question}");
        // Something typed before the question is no answer to it
        #[cfg(not(test))]
        while self.lines.try_recv().is_ok() {}
        #[cfg(test)]
        let _ = self.asking.as_ref().map(|a| a.send(()));
        let line = match &mut self.link {
            Some(link) => tokio::select! {
                line = self.lines.recv() => line,
                () = link.listen_on() => None,
            },
            None => None,
        };
        let line = match line {
            Some(line) => Some(line),
            None => self.lines.recv().await,
        };
        line.unwrap_or_default().trim().to_owned()
    }

    async fn agrees(&mut self, question: &str) -> bool {
        loop {
            let answer = self.ask(&format!("{question} Type y for yes or n for no, then press Enter.")).await.to_lowercase();
            match answer.chars().next() {
                Some('y') => return true,
                Some('n') => return false,
                _ if self.lines.is_closed() => return false,
                _ => {}
            }
        }
    }

    async fn call(&mut self, command: &str, args: Value) -> Result<Value, Refused> {
        self.command(command, None, args, 10).await
    }

    async fn command(&mut self, command: &str, event: Option<&str>, args: Value, seconds: u32) -> Result<Value, Refused> {
        match &mut self.link {
            Some(link) => link.call(command, event, args, self.second * seconds).await,
            None => Err(Refused { code: 0, message: "not connected".into() }),
        }
    }

    async fn wait(&mut self, seconds: u32) {
        if let Some(link) = &mut self.link {
            link.listen(self.second * seconds).await;
        }
    }

    /// What Discord reported since the last time.
    fn news(&mut self) -> Vec<Value> {
        let news = self.link.as_mut().map(|l| std::mem::take(&mut l.events)).unwrap_or_default();
        for event in news.iter().filter(|e| e["evt"] == "VOICE_CHANNEL_SELECT") {
            self.chosen = event["data"]["channel_id"].as_str().map(str::to_owned);
        }
        news
    }

    fn judge<T>(&mut self, what: &str, done: &Result<T, Refused>) {
        match done {
            Ok(_) => self.report.add(Sign::Yes, what),
            Err(e) => self.report.add(Sign::No, &format!("{what}: {e}")),
        }
    }

    // ---- Access

    async fn open(&mut self) -> bool {
        for _ in 0..5 {
            if let Some(pipe) = self.place.connect().await {
                match Link::open(pipe, &self.application, self.second * 10).await {
                    Ok((link, ready)) => {
                        self.link = Some(link);
                        self.me = ready["user"]["id"].as_str().unwrap_or_default().into();
                        return true;
                    }
                    Err(e) => {
                        self.report.add(Sign::No, &format!("Discord refuses the connection: {e}"));
                        return false;
                    }
                }
            }
            self.ask("Discord doesn't seem to be open. Open it, wait until you see your chats, then press Enter.").await;
        }
        self.report.add(Sign::No, "Discord's local connection wasn't found.");
        false
    }

    /// Gives the key. The first test showed that it works without a secret.
    async fn sign_in(&mut self, scopes: &[&str]) -> Option<String> {
        self.link = None;
        if !self.open().await {
            return None;
        }
        self.report.add(Sign::Yes, "Discord answers on this PC");
        let verifier = BASE64_URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>());
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier));
        println!("\n> Look at Discord now: it asks whether rustydeck may have access. Press Authorize there.");
        let args = json!({ "client_id": self.application, "scopes": scopes, "code_challenge": challenge, "code_challenge_method": "S256" });
        let answer = self.command("AUTHORIZE", None, args, 180).await;
        self.judge(&format!("Asking for access ({})", scopes.join(" ")), &answer);
        let code = answer.ok()?["code"].as_str()?.to_owned();

        let form = [
            ("grant_type", "authorization_code".into()),
            ("code", code),
            ("redirect_uri", BACK_TO.into()),
            ("code_verifier", verifier),
            ("client_id", self.application.clone()),
        ];
        let key = match self.place.post("oauth2/token", &form) {
            Ok((200, answer)) => answer["access_token"].as_str().map(str::to_owned).ok_or("no key in the answer".into()),
            Ok((_, answer)) => Err(format!("{} {}", answer["error"], answer["error_description"])),
            Err(e) => Err(format!("discord.com can't be reached: {e}")),
        };
        let key = match key {
            Ok(key) => key,
            Err(e) => {
                self.report.add(Sign::No, &format!("Getting a key: {e}"));
                return None;
            }
        };
        let done = self.call("AUTHENTICATE", json!({ "access_token": key })).await;
        self.judge("Signing in", &done);
        if let Some(me) = done.as_ref().ok().and_then(|d| d["user"]["id"].as_str()) {
            self.me = me.into();
        }
        done.ok().map(|_| key)
    }

    // ---- In a call

    async fn round(&mut self, call: Call) {
        let (title, please) = match call {
            Call::Server => {
                ("Call in a server", "Join a voice channel in a SERVER, with one other person. Then press Enter. Or type s to skip.")
            }
            Call::Private => (
                "Private call",
                "Leave that call, and call the other person in your PRIVATE chat. Press Enter when they have answered. Or type s to skip.",
            ),
        };
        self.report.title(title);
        if self.skips(please).await {
            return;
        }
        let Some(id) = self.find().await else { return };
        for event in IN_A_CALL {
            let done = self.command("SUBSCRIBE", Some(event), json!({ "channel_id": id }), 10).await;
            self.judge(&format!("Hearing about {event}"), &done);
        }
        self.sharing(
            &id,
            "You",
            "Share YOUR screen in this call. Press Enter when it is running. Or type s to skip.",
            "Can the other person see your stream?",
        )
        .await;
        self.sharing(
            &id,
            "The other person",
            "Now the OTHER person shares their screen. Press Enter when it is running. Or type s to skip.",
            "Do you see in Discord that they are live?",
        )
        .await;
    }

    async fn skips(&mut self, question: &str) -> bool {
        let skips = self.ask(question).await.eq_ignore_ascii_case("s");
        if skips {
            self.report.add(Sign::Note, "Skipped");
        }
        skips
    }

    /// Looks before, during and after, in all the ways there are.
    async fn sharing(&mut self, id: &str, who: &str, please: &str, sure: &str) {
        println!();
        self.report.add(Sign::Note, &format!("-- {who} --"));
        self.wait(1).await;
        self.news();
        let before = self.everybody(id).await;
        if self.skips(please).await {
            return;
        }
        self.wait(3).await;
        let during = self.everybody(id).await;
        let started = self.news();
        let really = self.agrees(sure).await;
        self.report.check(really, "You say that the stream is really running");
        self.ask("Stop that stream, then press Enter.").await;
        self.wait(3).await;
        let after = self.everybody(id).await;
        let stopped = self.news();

        for (when, news, changes) in [("start", started, self.changes(&before, &during)), ("stop", stopped, self.changes(&during, &after))]
        {
            self.report.check(!changes.is_empty(), &format!("At the {when}, what it says about the people changes: {changes:?}"));
            let told: Vec<String> = news.iter().map(|e| self.told(e)).collect();
            self.report.check(!told.is_empty(), &format!("At the {when}, it reports: {told:?}"));
        }
    }

    /// What Discord says about everybody in the call, asked in both ways.
    async fn everybody(&mut self, id: &str) -> Seen {
        let mut all = Seen::new();
        for (way, command, args) in
            [("asked", "GET_CHANNEL", json!({ "channel_id": id })), ("selected", "GET_SELECTED_VOICE_CHANNEL", json!({}))]
        {
            let channel = self.call(command, args).await.unwrap_or_default();
            for person in people(&channel) {
                let user = person["user"]["id"].as_str().unwrap_or_default();
                all.insert(format!("{user} {way}"), person);
            }
            // The call itself could say it, too
            let mut rest = channel;
            if let Some(rest) = rest.as_object_mut() {
                rest.remove("voice_states");
                rest.remove("messages");
            }
            all.insert(format!("call {way}"), rest);
        }
        all
    }

    fn changes(&self, before: &Seen, after: &Seen) -> BTreeSet<String> {
        let none = Value::Null;
        let keys: BTreeSet<&String> = before.keys().chain(after.keys()).collect();
        let of = |key: &str| {
            let who = key.split(' ').next().unwrap_or_default();
            if who == "call" { "the call" } else { self.whose(who) }
        };
        let change = |key: &&String| differences(before.get(*key).unwrap_or(&none), after.get(*key).unwrap_or(&none));
        keys.iter().flat_map(|key| change(key).into_iter().map(|c| format!("{}: {c}", of(key)))).collect()
    }

    fn whose(&self, user: &str) -> &'static str {
        if user == self.me { "you" } else { "the other" }
    }

    /// One report of Discord, without anything personal.
    fn told(&self, event: &Value) -> String {
        let data = &event["data"];
        let user = data["user"]["id"].as_str().or(data["user_id"].as_str());
        let who = user.map_or("nobody named", |u| self.whose(u));
        let fields: Vec<String> = fields(data).into_iter().filter(|f| !f.starts_with("user") && !f.starts_with("pan")).collect();
        format!("{} ({who}) {}", event["evt"].as_str().unwrap_or("?"), fields.join(" "))
    }

    fn is_me(&self, person: &Value) -> bool {
        person["user"]["id"] == self.me.as_str()
    }

    /// Discord is said to answer nothing for some private calls. Then the call it chose last is asked for.
    async fn find(&mut self) -> Option<String> {
        self.wait(1).await;
        self.news();
        let selected = self.call("GET_SELECTED_VOICE_CHANNEL", json!({})).await;
        self.judge("Asking which call you are in", &selected);
        let mut channel = selected.unwrap_or_default();
        if channel.is_null() {
            self.report.add(Sign::No, "Discord says that you are in no call");
            let id = self.chosen.clone();
            self.report.check(id.is_some(), "It did report that you went into a call");
            let asked = self.call("GET_CHANNEL", json!({ "channel_id": id? })).await;
            self.judge("Asking about that call", &asked);
            channel = asked.ok()?;
        }
        let people = people(&channel);
        let others = people.iter().filter(|p| !self.is_me(p)).count();
        self.report.check(
            others > 0,
            &format!("People in the call: {others} others, and you {}", if others < people.len() { "too" } else { "are missing" }),
        );
        channel["id"].as_str().map(str::to_owned)
    }
}

fn people(channel: &Value) -> Vec<Value> {
    channel["voice_states"].as_array().cloned().unwrap_or_default()
}
