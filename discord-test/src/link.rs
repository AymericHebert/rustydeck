//! Discord's local connection: 4 bytes for the kind, 4 for the length, then JSON.

use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, ReadHalf, WriteHalf};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::time::{Instant, timeout, timeout_at};

pub const HANDSHAKE: u32 = 0;
pub const FRAME: u32 = 1;
pub const CLOSE: u32 = 2;
pub const PING: u32 = 3;
pub const PONG: u32 = 4;
const LARGEST: u32 = 16 << 20;

pub trait Pipe: AsyncRead + AsyncWrite + Send + Unpin + 'static {}
impl<T: AsyncRead + AsyncWrite + Send + Unpin + 'static> Pipe for T {}

/// What went wrong, in Discord's words or ours.
#[derive(Debug)]
pub struct Refused {
    pub code: i64,
    pub message: String,
}

impl Refused {
    fn ours(message: &str) -> Self {
        Self { code: 0, message: message.into() }
    }
}

impl std::fmt::Display for Refused {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        if self.code != 0 {
            write!(f, "{}: ", self.code)?;
        }
        f.write_str(&self.message)
    }
}

pub struct Link<P> {
    write: WriteHalf<P>,
    frames: UnboundedReceiver<(u32, Vec<u8>)>,
    /// What Discord reported by itself, oldest first
    pub events: Vec<Value>,
    asked: u32,
}

impl<P: Pipe> Link<P> {
    /// Says which application this is. Gives what Discord answers, which tells who is logged in.
    pub async fn open(pipe: P, application: &str, patience: Duration) -> Result<(Self, Value), Refused> {
        let (read, write) = tokio::io::split(pipe);
        let (to, frames) = unbounded_channel();
        tokio::spawn(read_all(read, to));
        let mut link = Self { write, frames, events: Vec::new(), asked: 0 };
        link.send(HANDSHAKE, json!({ "v": 1, "client_id": application }).to_string().as_bytes()).await?;
        let ready = timeout(patience, link.next()).await.map_err(|_| Refused::ours("no answer"))??;
        if ready["evt"] != "READY" {
            return Err(refused(&ready["data"]));
        }
        Ok((link, ready["data"].clone()))
    }

    async fn send(&mut self, kind: u32, body: &[u8]) -> Result<(), Refused> {
        // In one piece: Discord must never see half of a message
        let mut all = Vec::with_capacity(8 + body.len());
        all.extend(kind.to_le_bytes());
        all.extend((body.len() as u32).to_le_bytes());
        all.extend(body);
        self.write.write_all(&all).await.map_err(|e| Refused::ours(&e.to_string()))
    }

    async fn next(&mut self) -> Result<Value, Refused> {
        loop {
            let Some((kind, body)) = self.frames.recv().await else { return Err(Refused::ours("the connection closed")) };
            match kind {
                PING => self.send(PONG, &body).await?,
                CLOSE => return Err(refused(&serde_json::from_slice(&body).unwrap_or_default())),
                FRAME => return serde_json::from_slice(&body).map_err(|e| Refused::ours(&e.to_string())),
                _ => {}
            }
        }
    }

    pub async fn call(&mut self, command: &str, event: Option<&str>, args: Value, patience: Duration) -> Result<Value, Refused> {
        self.asked += 1;
        let nonce = self.asked.to_string();
        let mut question = json!({ "cmd": command, "nonce": nonce, "args": args });
        if let Some(event) = event {
            question["evt"] = event.into();
        }
        self.send(FRAME, question.to_string().as_bytes()).await?;
        let end = Instant::now() + patience;
        loop {
            let mut answer = timeout_at(end, self.next()).await.map_err(|_| Refused::ours("no answer"))??;
            if answer["nonce"] != nonce.as_str() {
                self.events.push(answer);
            } else if answer["evt"] == "ERROR" {
                return Err(refused(&answer["data"]));
            } else {
                return Ok(answer["data"].take());
            }
        }
    }

    /// Collects what Discord reports, until the time is over.
    pub async fn listen(&mut self, time: Duration) {
        let end = Instant::now() + time;
        while let Ok(Ok(event)) = timeout_at(end, self.next()).await {
            self.events.push(event);
        }
    }

    /// Collects what Discord reports, until the connection ends. Made to be dropped halfway.
    pub async fn listen_on(&mut self) {
        while let Ok(event) = self.next().await {
            self.events.push(event);
        }
    }
}

fn refused(data: &Value) -> Refused {
    Refused { code: data["code"].as_i64().unwrap_or(0), message: data["message"].as_str().unwrap_or("refused without a reason").into() }
}

async fn read_all<P: Pipe>(mut read: ReadHalf<P>, to: UnboundedSender<(u32, Vec<u8>)>) {
    while let Ok(kind) = read.read_u32_le().await {
        let Ok(length) = read.read_u32_le().await else { return };
        if length > LARGEST {
            return;
        }
        let mut body = vec![0; length as usize];
        if read.read_exact(&mut body).await.is_err() || to.send((kind, body)).is_err() {
            return;
        }
    }
}
