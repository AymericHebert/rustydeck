//! The whole test against a pretend Discord: over a real named pipe on Windows, in memory elsewhere.

use std::collections::BTreeSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::mpsc::{UnboundedSender, unbounded_channel};

use crate::link::{CLOSE, FRAME, HANDSHAKE, PING, PONG, Pipe};
use crate::steps::{Place, Test};

const APPLICATION: &str = "1234567890123456789";
const ME: &str = "111111111111111111";
const MIRA: &str = "222222222222222222";
const CALL: &str = "333333333333333333";

#[derive(Default)]
struct State {
    // How this Discord behaves
    tester: bool,
    /// Hearing about a shared screen needs a permission of its own
    strict: bool,
    /// It says in the voice states who streams
    tells: bool,
    hides_private: bool,
    // What goes on in it
    private: bool,
    mine: bool,
    theirs: bool,
    scopes: BTreeSet<String>,
    challenge: Option<String>,
    revoked: bool,
    ponged: bool,
}

#[derive(Clone)]
struct Pretend {
    state: Arc<Mutex<State>>,
    #[cfg(windows)]
    pipe: String,
}

impl Pretend {
    fn new(state: State) -> Self {
        Self {
            state: Arc::new(Mutex::new(state)),
            #[cfg(windows)]
            pipe: format!(r"\\.\pipe\rustydeck-test-{:x}", rand::random::<u64>()),
        }
    }
}

impl Place for Pretend {
    #[cfg(windows)]
    type Pipe = tokio::net::windows::named_pipe::NamedPipeClient;
    #[cfg(not(windows))]
    type Pipe = tokio::io::DuplexStream;

    #[cfg(windows)]
    async fn connect(&self) -> Option<Self::Pipe> {
        use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};
        let server = ServerOptions::new().create(&self.pipe).unwrap();
        let client = ClientOptions::new().open(&self.pipe).unwrap();
        server.connect().await.unwrap();
        tokio::spawn(discord(server, self.state.clone()));
        Some(client)
    }

    #[cfg(not(windows))]
    async fn connect(&self) -> Option<Self::Pipe> {
        let (server, client) = tokio::io::duplex(1 << 16);
        tokio::spawn(discord(server, self.state.clone()));
        Some(client)
    }

    fn post(&self, path: &str, form: &[(&str, String)]) -> Result<(u16, Value), String> {
        use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
        use sha2::{Digest, Sha256};
        let get = |name: &str| form.iter().find(|(n, _)| *n == name).map(|(_, v)| v.as_str());
        let mut state = self.state.lock().unwrap();
        assert_eq!(get("client_id"), Some(APPLICATION));
        if path == "oauth2/token/revoke" {
            state.revoked = true;
            return Ok((200, json!({})));
        }
        assert_eq!(get("redirect_uri"), Some("http://127.0.0.1/callback"));
        assert_eq!(get("code_verifier").map(|v| BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(v))), state.challenge);
        Ok((200, json!({ "access_token": "the-access-key", "expires_in": 604_800 })))
    }
}

fn person(state: &State, id: &str) -> Value {
    let (nick, streams) = if id == ME { ("Secret Me", state.mine) } else { ("Mira", state.theirs) };
    let mut person = json!({ "nick": nick, "volume": 100, "user": { "id": id, "username": nick }, "voice_state": { "self_mute": false } });
    if state.tells {
        person["voice_state"]["self_stream"] = streams.into();
    }
    person
}

fn channel(state: &State) -> Value {
    let (kind, name, server) = if state.private { (1, "", Value::Null) } else { (2, "Den", json!("444444444444444444")) };
    json!({ "id": CALL, "type": kind, "name": name, "guild_id": server, "voice_states": [person(state, ME), person(state, MIRA)] })
}

fn answer(state: &mut State, command: &str, event: &Value, args: &Value) -> Result<Value, (i64, &'static str)> {
    Ok(match command {
        "AUTHORIZE" if !state.tester => return Err((5000, "OAuth2 Error: invalid_scope: bad")),
        "AUTHORIZE" => {
            state.scopes = args["scopes"].as_array().unwrap().iter().map(|s| s.as_str().unwrap().to_owned()).collect();
            state.challenge = args["code_challenge"].as_str().map(str::to_owned);
            json!({ "code": "the-code" })
        }
        "AUTHENTICATE" if args["access_token"] == "the-access-key" => json!({ "user": { "id": ME } }),
        "SUBSCRIBE" if event == "SCREENSHARE_STATE_UPDATE" && state.strict && !state.scopes.contains("rpc.screenshare.read") => {
            return Err((4006, "Not authenticated or invalid scope"));
        }
        "SUBSCRIBE" => json!({}),
        "GET_SELECTED_VOICE_CHANNEL" if state.private && state.hides_private => Value::Null,
        "GET_SELECTED_VOICE_CHANNEL" | "GET_CHANNEL" => channel(state),
        // Nothing else may be asked: this test only looks
        _ => return Err((4002, "Invalid command")),
    })
}

async fn discord(pipe: impl Pipe, state: Arc<Mutex<State>>) {
    let (mut read, mut write) = tokio::io::split(pipe);
    let (to, mut out) = unbounded_channel::<(u32, Value)>();
    tokio::spawn(async move {
        while let Some((kind, body)) = out.recv().await {
            let body = body.to_string();
            let mut all = [kind.to_le_bytes(), (body.len() as u32).to_le_bytes()].concat();
            all.extend(body.as_bytes());
            if write.write_all(&all).await.is_err() {
                return;
            }
        }
    });
    tokio::spawn(chatter(to.clone(), state.clone()));
    while let Ok(kind) = read.read_u32_le().await {
        let mut body = vec![0; read.read_u32_le().await.unwrap() as usize];
        read.read_exact(&mut body).await.unwrap();
        let asked: Value = serde_json::from_slice(&body).unwrap();
        let reply = match kind {
            HANDSHAKE if asked["client_id"] == APPLICATION => {
                (FRAME, json!({ "cmd": "DISPATCH", "evt": "READY", "data": { "user": { "id": ME } } }))
            }
            HANDSHAKE => (CLOSE, json!({ "code": 4000, "message": "Invalid Client ID" })),
            PONG => {
                state.lock().unwrap().ponged = true;
                continue;
            }
            _ => {
                let command = asked["cmd"].as_str().unwrap();
                let done = answer(&mut state.lock().unwrap(), command, &asked["evt"], &asked["args"]);
                let (event, data) = match done {
                    Ok(data) => (Value::Null, data),
                    Err((code, message)) => (json!("ERROR"), json!({ "code": code, "message": message })),
                };
                (FRAME, json!({ "cmd": command, "nonce": asked["nonce"], "evt": event, "data": data }))
            }
        };
        if to.send(reply).is_err() {
            return;
        }
    }
}

/// What Discord reports by itself: when a call is chosen, and when a stream starts or stops.
async fn chatter(to: UnboundedSender<(u32, Value)>, state: Arc<Mutex<State>>) {
    let mut before = (None, false, false);
    loop {
        tokio::time::sleep(Duration::from_millis(4)).await;
        let mut events = vec![(PING, json!({}))];
        {
            let state = state.lock().unwrap();
            let report = |event: &str, data: Value| (FRAME, json!({ "cmd": "DISPATCH", "evt": event, "data": data }));
            if before.0 != Some(state.private) {
                events.push(report("VOICE_CHANNEL_SELECT", json!({ "channel_id": CALL })));
            }
            if before.1 != state.mine {
                let app = json!({ "name": "Secret Game" });
                events.push(report("SCREENSHARE_STATE_UPDATE", json!({ "active": state.mine, "pid": 4711, "application": app })));
            }
            if before.2 != state.theirs && state.tells {
                events.push(report("VOICE_STATE_UPDATE", person(&state, MIRA)));
            }
            before = (Some(state.private), state.mine, state.theirs);
        }
        for event in events {
            if to.send(event).is_err() {
                return;
            }
        }
    }
}

/// Plays the owner, who gives these answers. The words with a star also do something in the pretend Discord.
async fn play(pretend: Pretend, answers: &[&str]) -> String {
    let (to, lines) = unbounded_channel();
    let (asking, mut asked) = unbounded_channel();
    let answers: Vec<String> = answers.iter().map(|&a| a.to_owned()).collect();
    let state = pretend.state.clone();
    tokio::spawn(async move {
        for answer in answers {
            // Only after the question, however slow this PC is
            if asked.recv().await.is_none() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(60)).await;
            let does = {
                let mut state = state.lock().unwrap();
                match answer.as_str() {
                    "*private" => state.private = true,
                    "*mine" => state.mine = true,
                    "*theirs" => state.theirs = true,
                    "*stop" => (state.mine, state.theirs) = (false, false),
                    _ => {}
                }
                answer.starts_with('*')
            };
            if to.send(if does { String::new() } else { answer }).is_err() {
                return;
            }
        }
    });
    let mut test = Test::new(pretend, lines, None, Duration::from_millis(20));
    test.asking = Some(asking);
    tokio::time::timeout(Duration::from_secs(60), test.run()).await.expect("the test ends");
    let text = test.report.text;
    println!("{text}");
    for secret in [APPLICATION, ME, MIRA, CALL, "Mira", "Secret", "Den", "the-access-key", "the-code", "4711"] {
        assert!(!text.contains(secret), "{secret} is in the report");
    }
    text
}

const STREAMS: [&str; 6] = ["*mine", "y", "*stop", "*theirs", "y", "*stop"];

#[tokio::test(flavor = "multi_thread")]
async fn a_discord_that_tells() {
    let pretend = Pretend::new(State { tester: true, tells: true, hides_private: true, ..State::default() });
    let text = play(pretend.clone(), &[&["abc", APPLICATION, ""][..], &STREAMS, &["*private"], &STREAMS].concat()).await;
    assert_eq!(
        text.matches(r#"At the start, what it says about the people changes: {"the other: voice_state.self_stream=true"}"#).count(),
        2
    );
    assert_eq!(text.matches(r#"At the stop, what it says about the people changes: {"you: voice_state.self_stream=false"}"#).count(), 2);
    assert_eq!(text.matches("VOICE_STATE_UPDATE (the other)").count(), 4);
    let state = pretend.state.lock().unwrap();
    assert!(state.revoked && state.ponged && !state.scopes.contains("rpc.screenshare.read"));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_discord_that_tells_only_about_me() {
    let pretend = Pretend::new(State { tester: true, strict: true, ..State::default() });
    let text = play(pretend, &[&[APPLICATION, ""][..], &STREAMS, &["s"]].concat()).await;
    assert!(
        text.contains("[NO]  Hearing about SCREENSHARE_STATE_UPDATE: 4006")
            && text.contains("[yes] Hearing about SCREENSHARE_STATE_UPDATE")
    );
    let (me, other) = text.split_once("-- The other person --").unwrap();
    assert!(me.contains("SCREENSHARE_STATE_UPDATE (nobody named) active=true"), "{text}");
    assert!(
        other.contains("[NO]  At the start, it reports: []")
            && other.contains("[NO]  At the start, what it says about the people changes: {}")
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn not_a_tester() {
    let text = play(Pretend::new(State::default()), &[APPLICATION]).await;
    assert!(text.contains("invalid_scope") && text.contains("there is no access"));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_wrong_application() {
    let text = play(Pretend::new(State::default()), &["9999999999999999999"]).await;
    assert!(text.contains("4000: Invalid Client ID"));
}

/// Only on Windows, and only when asked for, because it uses the internet: Discord must refuse a key that never was one.
#[cfg(windows)]
#[test]
#[ignore]
fn discord_can_be_reached() {
    let form = [("grant_type", "authorization_code".to_owned()), ("code", "none".into()), ("client_id", "1".into())];
    let (status, answer) = crate::ThisPc.post("oauth2/token", &form).unwrap();
    println!("{status} {answer}");
    assert!((400..500).contains(&status));
}
