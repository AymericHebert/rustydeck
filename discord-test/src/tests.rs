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
    needs_secret: bool,
    hides_private: bool,
    // What goes on in it
    private: bool,
    joined: bool,
    mute: bool,
    deaf: bool,
    volume: i64,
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
            state: Arc::new(Mutex::new(State { joined: true, volume: 80, ..state })),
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
        if get("client_secret").is_none() && state.needs_secret {
            return Ok((401, json!({ "error": "invalid_client" })));
        }
        if get("grant_type") == Some("authorization_code") {
            assert_eq!(get("redirect_uri"), Some("http://127.0.0.1/callback"));
            let proof = get("code_verifier").map(|v| BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(v)));
            assert_eq!(proof, state.challenge);
        } else {
            assert_eq!(get("refresh_token"), Some("the-refresh-key"));
        }
        Ok((200, json!({ "access_token": "the-access-key", "refresh_token": "the-refresh-key", "expires_in": 604_800 })))
    }
}

fn settings(state: &State) -> Value {
    json!({ "mute": state.mute || state.deaf, "deaf": state.deaf })
}

fn channel(state: &State) -> Value {
    let person = |id: &str, nick: &str, volume: i64| json!({ "nick": nick, "volume": volume, "mute": false, "user": { "id": id, "username": nick }, "voice_state": { "self_mute": false } });
    let seen = !(state.private && state.hides_private && !state.scopes.contains("dm_channels.read"));
    let people = if seen { vec![person(ME, "Secret Me", 100), person(MIRA, "Mira", state.volume)] } else { Vec::new() };
    let (kind, name, server) = if state.private { (1, "", Value::Null) } else { (2, "Den", json!("444444444444444444")) };
    json!({ "id": CALL, "type": kind, "name": name, "guild_id": server, "voice_states": people })
}

fn answer(state: &mut State, command: &str, args: &Value) -> Result<Value, (i64, &'static str)> {
    Ok(match command {
        "AUTHORIZE" if !state.tester => return Err((5000, "OAuth2 Error: invalid_scope: bad")),
        "AUTHORIZE" if args["redirect_uri"].is_null() => return Err((5000, "OAuth2 Error: invalid_request: Missing \"redirect_uri\"")),
        "AUTHORIZE" => {
            state.scopes = args["scopes"].as_array().unwrap().iter().map(|s| s.as_str().unwrap().to_owned()).collect();
            state.challenge = args["code_challenge"].as_str().map(str::to_owned);
            json!({ "code": "the-code" })
        }
        "AUTHENTICATE" if args["access_token"] == "the-access-key" => json!({ "user": { "id": ME } }),
        "SUBSCRIBE" | "GET_GUILD" => json!({}),
        "GET_VOICE_SETTINGS" => settings(state),
        "SET_VOICE_SETTINGS" => {
            state.mute = args["mute"].as_bool().unwrap_or(state.mute);
            state.deaf = args["deaf"].as_bool().unwrap_or(state.deaf);
            settings(state)
        }
        "GET_SELECTED_VOICE_CHANNEL" if !state.joined || (state.private && state.hides_private) => Value::Null,
        "GET_SELECTED_VOICE_CHANNEL" | "GET_CHANNEL" => channel(state),
        "SET_USER_VOICE_SETTINGS" => {
            assert_eq!(args["user_id"], MIRA);
            state.volume = args["volume"].as_i64().unwrap();
            args.clone()
        }
        "SELECT_VOICE_CHANNEL" => {
            state.joined = !args["channel_id"].is_null();
            channel(state)
        }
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
                let done = answer(&mut state.lock().unwrap(), command, &asked["args"]);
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

/// Everything that happens by itself, over and over.
async fn chatter(to: UnboundedSender<(u32, Value)>, state: Arc<Mutex<State>>) {
    for n in 0.. {
        tokio::time::sleep(Duration::from_millis(4)).await;
        let joined = state.lock().unwrap().joined;
        let events = [
            ("SPEAKING_START", json!({ "user_id": ME })),
            ("SPEAKING_START", json!({ "user_id": MIRA })),
            ("SPEAKING_STOP", json!({ "user_id": MIRA })),
            ("VOICE_SETTINGS_UPDATE", json!({ "mute": n % 2 == 0 })),
            ("VOICE_CHANNEL_SELECT", json!({ "channel_id": joined.then_some(CALL) })),
            ("VOICE_STATE_UPDATE", json!({ "voice_state": { "self_stream": true } })),
        ];
        for (event, data) in events {
            if to.send((FRAME, json!({ "cmd": "DISPATCH", "evt": event, "data": data }))).is_err() {
                return;
            }
        }
        let _ = to.send((PING, json!({})));
    }
}

/// Plays the owner, who gives these answers. Starting a private call is what "private" does.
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
            tokio::time::sleep(Duration::from_millis(100)).await;
            let private = answer == "private";
            if private {
                let mut state = state.lock().unwrap();
                (state.private, state.joined) = (true, true);
            }
            if to.send(if private { String::new() } else { answer }).is_err() {
                return;
            }
        }
    });
    let mut test = Test::new(pretend, lines, None, Duration::from_millis(5));
    test.asking = Some(asking);
    tokio::time::timeout(Duration::from_secs(60), test.run()).await.expect("the test ends");
    let text = test.report.text;
    println!("{text}");
    for secret in [APPLICATION, ME, MIRA, CALL, "Mira", "Secret Me", "Den", "the-access-key", "the-refresh-key", "the-code", "my-secret"] {
        assert!(!text.contains(secret), "{secret} is in the report");
    }
    text
}

const SERVER: [&str; 11] = ["", "y", "", "", "", "y", "", "", "", "y", "private"];

#[tokio::test(flavor = "multi_thread")]
async fn everything_allowed() {
    let pretend = Pretend::new(State { tester: true, ..State::default() });
    let text = play(pretend.clone(), &[&["abc", APPLICATION][..], &SERVER, &["y", "", "", "", "y", "", "y"]].concat()).await;
    // A private call has no name, which is worth a note and no fault
    assert_eq!(text.matches("[NO]").collect::<Vec<_>>().len(), 1, "{text}");
    assert!(text.contains("[NO]  The call has a name") && text.contains("[yes] The key of this test is thrown away"));
    let state = pretend.state.lock().unwrap();
    assert!(!state.mute && !state.deaf && state.volume == 80 && state.revoked && state.ponged, "all is as it was");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_secret_and_a_hidden_private_call() {
    let pretend = Pretend::new(State { tester: true, needs_secret: true, hides_private: true, ..State::default() });
    let text = play(pretend, &[&[APPLICATION, "my-secret"][..], &SERVER, &["y"]].concat()).await;
    assert!(text.contains("[NO]  Getting a key, without a secret: invalid_client"));
    assert!(text.contains("[yes] Getting a key, with a secret"));
    let (before, after) = text.split_once("with one more permission").unwrap();
    assert!(before.contains("[NO]  People in the call: 0 others") && after.contains("[yes] People in the call: 1 others"));
}

#[tokio::test(flavor = "multi_thread")]
async fn not_a_tester() {
    let text = play(Pretend::new(State::default()), &[APPLICATION, ""]).await;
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
