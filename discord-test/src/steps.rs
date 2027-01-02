//! The test, step by step. It puts back whatever it changes.

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::time::Duration;

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::mpsc::UnboundedReceiver;

use crate::link::{Link, Pipe, Refused};
use crate::report::{Report, Sign, fields};

const SCOPES: [&str; 3] = ["rpc", "rpc.voice.read", "rpc.voice.write"];
/// Might be needed to see who is in a private call
const PRIVATE: &str = "dm_channels.read";
/// The owner enters the same one at Discord. Nothing ever opens it.
const BACK_TO: &str = "http://127.0.0.1/callback";
const EVERYWHERE: [&str; 3] = ["VOICE_CHANNEL_SELECT", "VOICE_SETTINGS_UPDATE", "VOICE_CONNECTION_STATUS"];
const IN_A_CALL: [&str; 5] = ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP"];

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

struct Keys {
    access: String,
    refresh: Option<String>,
}

pub struct Test<W: Place> {
    place: W,
    lines: UnboundedReceiver<String>,
    pub report: Report,
    second: Duration,
    link: Option<Link<W::Pipe>>,
    application: String,
    secret: Option<String>,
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
            secret: None,
            me: String::new(),
            chosen: None,
            #[cfg(test)]
            asking: None,
        }
    }

    pub async fn run(&mut self) {
        println!("rustydeck: what does Discord allow?\n");
        println!("This changes your mute, your deafen and how loud one person is, and puts each of them back.");
        println!("The report holds no names, no keys and nothing that anybody says.\n");
        self.report.add(Sign::Note, concat!("rustydeck Discord test ", env!("CARGO_PKG_VERSION")));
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
        let Some(mut keys) = self.sign_in(&SCOPES).await else {
            self.report.add(Sign::No, "The test stopped here, because there is no access.");
            return;
        };
        self.listen_everywhere().await;
        let settings = self.call("GET_VOICE_SETTINGS", json!({})).await;
        self.judge("Reading your mute and deafen", &settings);

        self.round(Call::Server).await;
        let found = self.round(Call::Private).await;
        if found == Some(false) {
            self.report.title("Private call, with one more permission");
            println!("  Discord asks once more. Stay in the private call.");
            if let Some(more) = self.sign_in(&[&SCOPES[..], &[PRIVATE]].concat()).await {
                keys = more;
                self.listen_everywhere().await;
                self.find(Call::Private).await;
            }
        }
        self.again(&mut keys).await;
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

    /// First without a secret. If that fails, with one.
    async fn sign_in(&mut self, scopes: &[&str]) -> Option<Keys> {
        self.link = None;
        if !self.open().await {
            return None;
        }
        self.report.add(Sign::Yes, "Discord answers on this PC");
        let keys = if self.secret.is_none() { self.keys(scopes).await } else { None };
        let keys = match keys {
            Some(keys) => keys,
            None => {
                if self.secret.is_none() {
                    println!("\n  It didn't work without a secret. The report says why.");
                    println!(
                        "  If it says invalid_scope: add yourself as an App Tester, accept the invitation, and start this test again."
                    );
                    let secret = self.ask("Paste the Client Secret, to try it that way. It isn't saved. Or press Enter to stop.").await;
                    if secret.is_empty() {
                        return None;
                    }
                    self.secret = Some(secret);
                }
                let keys = self.keys(scopes).await;
                if keys.is_none() {
                    self.secret = None;
                }
                keys?
            }
        };
        let done = self.call("AUTHENTICATE", json!({ "access_token": keys.access })).await;
        self.judge("Signing in with the key that Discord gave", &done);
        if let Some(me) = done.as_ref().ok().and_then(|d| d["user"]["id"].as_str()) {
            self.me = me.into();
        }
        done.ok().map(|_| keys)
    }

    async fn keys(&mut self, scopes: &[&str]) -> Option<Keys> {
        let how = if self.secret.is_some() { "with a secret" } else { "without a secret" };
        let verifier = BASE64_URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>());
        let mut args = json!({ "client_id": self.application, "scopes": scopes });
        if self.secret.is_none() {
            args["code_challenge"] = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier)).into();
            args["code_challenge_method"] = "S256".into();
        }
        println!("\n> Look at Discord now: it asks whether rustydeck may have access. Press Authorize there.");
        let mut answer = self.command("AUTHORIZE", None, args.clone(), 180).await;
        if answer.as_ref().is_err_and(|e| e.message.contains("redirect_uri")) {
            self.report.add(Sign::Note, "Discord wants the redirect address when asking, too");
            args["redirect_uri"] = BACK_TO.into();
            answer = self.command("AUTHORIZE", None, args, 180).await;
        }
        self.judge(&format!("Asking for access, {how} ({})", scopes.join(" ")), &answer);
        let code = answer.ok()?["code"].as_str()?.to_owned();

        let mut form = vec![("grant_type", "authorization_code".into()), ("code", code), ("redirect_uri", BACK_TO.into())];
        if self.secret.is_none() {
            form.push(("code_verifier", verifier));
        }
        self.exchange(&format!("Getting a key, {how}"), form)
    }

    fn exchange(&mut self, what: &str, mut form: Vec<(&str, String)>) -> Option<Keys> {
        form.push(("client_id", self.application.clone()));
        form.extend(self.secret.clone().map(|s| ("client_secret", s)));
        let (good, answer) = match self.place.post("oauth2/token", &form) {
            Ok((status, answer)) => (status == 200, answer),
            Err(e) => {
                self.report.add(Sign::No, &format!("{what}: discord.com can't be reached: {e}"));
                return None;
            }
        };
        let text = |name: &str| answer[name].as_str().map(str::to_owned);
        if let (true, Some(access)) = (good, text("access_token")) {
            let days = answer["expires_in"].as_i64().unwrap_or(0) / 86_400;
            self.report.add(Sign::Yes, &format!("{what}. It lasts {days} days"));
            return Some(Keys { access, refresh: text("refresh_token") });
        }
        let why = [text("error"), text("error_description"), text("message")].into_iter().flatten().collect::<Vec<_>>().join(", ");
        self.report.add(Sign::No, &format!("{what}: {why}"));
        None
    }

    async fn listen_everywhere(&mut self) {
        for event in EVERYWHERE {
            let done = self.command("SUBSCRIBE", Some(event), json!({}), 10).await;
            self.judge(&format!("Hearing about {event}"), &done);
        }
    }

    // ---- In a call

    /// `None` if the owner skips it. Otherwise whether the people in the call could be seen.
    async fn round(&mut self, call: Call) -> Option<bool> {
        let (title, please) = match call {
            Call::Server => (
                "Call in a server",
                "Join a voice channel in a SERVER, with at least one other person in it. Then press Enter. Or type s to skip.",
            ),
            Call::Private => (
                "Private call",
                "Leave that call, and start a PRIVATE call with one person. Press Enter when they have answered. Or type s to skip.",
            ),
        };
        self.report.title(title);
        if self.ask(please).await.eq_ignore_ascii_case("s") {
            self.report.add(Sign::Note, "Skipped");
            return None;
        }
        let Some((id, channel)) = self.find(call).await else { return Some(false) };
        if people(&channel).iter().all(|p| self.is_me(p)) {
            self.report.add(Sign::No, "Without anybody else there, the rest can't be tried in this call");
            return Some(false);
        }
        for event in IN_A_CALL {
            let done = self.command("SUBSCRIBE", Some(event), json!({ "channel_id": id }), 10).await;
            self.judge(&format!("Hearing about {event}"), &done);
        }
        self.talking().await;
        self.own_switches().await;
        self.loudness(&id, &channel).await;
        if call == Call::Server {
            self.streaming(&id).await;
        }
        self.leaving(&id, call).await;
        Some(true)
    }

    fn is_me(&self, person: &Value) -> bool {
        person["user"]["id"] == self.me.as_str()
    }

    /// Discord is said to answer nothing for some private calls. Then the call it chose last is asked for.
    async fn find(&mut self, call: Call) -> Option<(String, Value)> {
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
        let kind = match channel["type"].as_i64() {
            Some(1) => "private call with one person",
            Some(3) => "private call with a group",
            Some(2) => "voice channel of a server",
            Some(13) => "stage of a server",
            _ => "unknown",
        };
        self.report.add(Sign::Note, &format!("Kind of call: {kind}"));
        let named = channel["name"].as_str().is_some_and(|n| !n.is_empty());
        self.report.check(named, "The call has a name");
        if let (Call::Server, Some(server)) = (call, channel["guild_id"].as_str()) {
            let asked = self.call("GET_GUILD", json!({ "guild_id": server })).await;
            self.judge("The name of the server", &asked);
        }

        let people = people(&channel);
        let others = people.iter().filter(|p| !self.is_me(p)).count();
        self.report.check(
            others > 0,
            &format!("People in the call: {others} others, and you {}", if others < people.len() { "too" } else { "are missing" }),
        );
        if let Some(first) = people.iter().find(|p| !self.is_me(p)) {
            let known = fields(first).into_iter().collect::<Vec<_>>().join(", ");
            self.report.add(Sign::Note, &format!("What it says about a person: {known}"));
        }
        if !people.is_empty() {
            println!("\n  Discord says these people are in the call (this stays on your screen, and isn't in the report):");
            for person in &people {
                println!("    - {}", name(person));
            }
            let right = self.agrees("Is that right, with everybody in it?").await;
            self.report.check(right, "You say that the list is right");
        }
        Some((channel["id"].as_str()?.to_owned(), channel))
    }

    async fn talking(&mut self) {
        self.news();
        self.ask("Next: who is talking. Press Enter. Then you AND the others say something, for 15 seconds.").await;
        println!("  Talk now...");
        self.wait(15).await;
        let news = self.news();
        let who: BTreeSet<&str> =
            news.iter().filter(|e| e["evt"] == "SPEAKING_START").filter_map(|e| e["data"]["user_id"].as_str()).collect();
        let others = who.iter().filter(|id| **id != self.me).count();
        self.report.check(others > 0, &format!("It shows when others talk ({others} of them did)"));
        self.report.check(who.contains(self.me.as_str()), "It shows when you talk");
        self.report.check(news.iter().any(|e| e["evt"] == "SPEAKING_STOP"), "It shows when somebody stops talking");
    }

    async fn own_switches(&mut self) {
        println!("\n  Now this test mutes and deafens you for a moment, and puts it back.");
        let before = match self.call("GET_VOICE_SETTINGS", json!({})).await {
            Ok(settings) => settings,
            failed => return self.judge("Reading your mute and deafen", &failed),
        };
        let (mute, deaf) = (before["mute"] == true, before["deaf"] == true);
        for (name, was) in [("mute", mute), ("deaf", deaf)] {
            let done = self.call("SET_VOICE_SETTINGS", json!({ name: !was })).await;
            self.judge(&format!("Changing your {name}"), &done);
            self.wait(2).await;
            let now = self.call("GET_VOICE_SETTINGS", json!({})).await.unwrap_or_default();
            self.report.check(now[name] == !was, &format!("Your {name} really changed"));
            self.report.add(Sign::Note, &format!("After that: mute={}, deaf={}", now["mute"], now["deaf"]));
            let back = self.call("SET_VOICE_SETTINGS", json!({ "mute": mute, "deaf": deaf })).await;
            self.judge("Putting it back", &back);
            self.wait(1).await;
        }
        let now = self.call("GET_VOICE_SETTINGS", json!({})).await.unwrap_or_default();
        self.report.check(now["mute"] == mute && now["deaf"] == deaf, "Everything is as it was before");

        self.news();
        self.ask("Now you: in Discord, mute yourself, wait two seconds, and unmute yourself. Then press Enter.").await;
        self.wait(1).await;
        let told: Vec<Value> = self.news().into_iter().filter(|e| e["evt"] == "VOICE_SETTINGS_UPDATE").collect();
        self.report.check(!told.is_empty(), "It reports when you mute yourself in Discord");
        let values: BTreeSet<String> = told.iter().map(|e| e["data"]["mute"].to_string()).collect();
        self.report.check(values.len() > 1, &format!("That report says whether you are muted ({values:?})"));
    }

    async fn loudness(&mut self, id: &str, channel: &Value) {
        let Some(person) = people(channel).into_iter().find(|p| !self.is_me(p)) else {
            return self.report.add(Sign::No, "How loud a person is: nobody to try it with");
        };
        let user = person["user"]["id"].clone();
        let Some(was) = person["volume"].as_f64().map(|v| v.round() as i64) else {
            return self.report.add(Sign::No, "Discord doesn't say how loud a person is");
        };
        self.report.add(Sign::Yes, &format!("It says how loud a person is ({was})"));
        let quiet = if was > 30 { 15 } else { 100 };
        self.ask(&format!(
            "Next: {} gets {} for a moment. Ask them to keep talking, then press Enter.",
            name(&person),
            if quiet < was { "quieter" } else { "louder" }
        ))
        .await;
        let done = self.call("SET_USER_VOICE_SETTINGS", json!({ "user_id": user, "volume": quiet })).await;
        self.judge("Changing how loud a person is", &done);
        if done.is_ok() {
            self.wait(1).await;
            let now = self.call("GET_CHANNEL", json!({ "channel_id": id })).await.unwrap_or_default();
            let now = people(&now).iter().find(|p| p["user"]["id"] == user).and_then(|p| p["volume"].as_f64());
            self.report.check(
                now.is_some_and(|v| (v - quiet as f64).abs() < 2.0),
                &format!("Discord then says {}, and {quiet} was asked for", now.map_or("nothing".into(), |v| v.round().to_string())),
            );
            let heard = self.agrees("Did you hear the difference?").await;
            self.report.check(heard, "You heard the difference");
        }
        let back = self.call("SET_USER_VOICE_SETTINGS", json!({ "user_id": user, "volume": was })).await;
        self.judge("Putting it back", &back);
        if back.is_err() {
            println!("  Please put it back yourself: right-click the person in Discord, and move User Volume.");
        }
    }

    async fn streaming(&mut self, id: &str) {
        let me = self.me.clone();
        let mine =
            |channel: Value| people(&channel).into_iter().find(|p| p["user"]["id"] == me.as_str()).map(|p| fields(&p)).unwrap_or_default();
        let before = mine(self.call("GET_CHANNEL", json!({ "channel_id": id })).await.unwrap_or_default());
        self.news();
        if self.ask("Next: streaming. Share your screen in Discord, then press Enter. Or type s to skip.").await.eq_ignore_ascii_case("s") {
            return self.report.add(Sign::Note, "Streaming: skipped");
        }
        self.wait(2).await;
        let after = mine(self.call("GET_CHANNEL", json!({ "channel_id": id })).await.unwrap_or_default());
        let news = self.news();
        let reported: BTreeSet<String> =
            news.iter().filter(|e| e["evt"] == "VOICE_STATE_UPDATE").flat_map(|e| fields(&e["data"])).collect();
        let new: Vec<&String> = after.union(&reported).filter(|f| !before.contains(*f)).collect();
        let shown = new.iter().any(|f| f.contains("stream") || f.contains("video"));
        self.report.check(shown, &format!("It shows who streams (what changed: {new:?})"));
        self.ask("Stop sharing your screen, then press Enter.").await;
    }

    async fn leaving(&mut self, id: &str, call: Call) {
        self.news();
        self.ask("Last for this call: the test leaves it. Press Enter.").await;
        let left = self.call("SELECT_VOICE_CHANNEL", json!({ "channel_id": null })).await;
        self.judge("Leaving the call", &left);
        self.wait(2).await;
        let told = self.news().iter().any(|e| e["evt"] == "VOICE_CHANNEL_SELECT" && e["data"]["channel_id"].is_null());
        self.report.check(told, "It reports that you left");
        let gone = self.agrees("Are you out of the call now?").await;
        self.report.check(gone, "You say that you left");
        // A private call could ring the other person again
        if call == Call::Server {
            let back = self.call("SELECT_VOICE_CHANNEL", json!({ "channel_id": id })).await;
            self.judge("Joining it again", &back);
            self.wait(2).await;
        }
    }

    // ---- Later

    /// As after closing and opening Discord, and as after a week.
    async fn again(&mut self, keys: &mut Keys) {
        self.report.title("Next time");
        self.link = None;
        tokio::time::sleep(self.second * 2).await;
        if self.open().await {
            let done = self.call("AUTHENTICATE", json!({ "access_token": keys.access })).await;
            self.judge("Connecting again with the same key, without a question", &done);
        }
        if let Some(refresh) = keys.refresh.take() {
            let form = vec![("grant_type", "refresh_token".into()), ("refresh_token", refresh)];
            if let Some(new) = self.exchange("Getting the next key before the old one ends", form) {
                *keys = new;
                self.link = None;
                if self.open().await {
                    let done = self.call("AUTHENTICATE", json!({ "access_token": keys.access })).await;
                    self.judge("Signing in with the next key", &done);
                }
            }
        } else {
            self.report.add(Sign::No, "Discord gave nothing to get the next key with");
        }
        let mut form = vec![("token", keys.access.clone()), ("client_id", self.application.clone())];
        form.extend(self.secret.clone().map(|s| ("client_secret", s)));
        let thrown = matches!(self.place.post("oauth2/token/revoke", &form), Ok((200, _)));
        self.report.check(thrown, "The key of this test is thrown away");
    }
}

fn people(channel: &Value) -> Vec<Value> {
    channel["voice_states"].as_array().cloned().unwrap_or_default()
}

fn name(person: &Value) -> &str {
    let names = [&person["nick"], &person["user"]["global_name"], &person["user"]["username"]];
    names.into_iter().filter_map(Value::as_str).find(|n| !n.is_empty()).unwrap_or("(no name)")
}
