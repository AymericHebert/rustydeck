//! Discord's local connection: 4 bytes for the kind, 4 for the length, then JSON.

use std::collections::VecDeque;
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, ReadHalf, WriteHalf};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::task::AbortHandle;
use tokio::time::{Instant, timeout_at};

const HANDSHAKE: u32 = 0;
const FRAME: u32 = 1;
const CLOSE: u32 = 2;
const PING: u32 = 3;
const PONG: u32 = 4;
const LARGEST: u32 = 16 << 20;

/// How long Discord may take for an answer that needs nobody
pub const PATIENCE: Duration = Duration::from_secs(8);

pub trait Pipe: AsyncRead + AsyncWrite + Send + Unpin + 'static {}
impl<T: AsyncRead + AsyncWrite + Send + Unpin + 'static> Pipe for T {}

#[derive(Debug)]
pub enum Trouble {
    /// The connection is over, or Discord doesn't answer
    Lost,
    /// Discord said no, in its own words
    Refused { code: i64, message: String },
}

pub struct Link {
    write: UnboundedSender<Vec<u8>>,
    frames: UnboundedReceiver<(u32, Vec<u8>)>,
    /// What Discord reported by itself while it was asked something else, oldest first
    early: VecDeque<Value>,
    asked: u64,
    reading: AbortHandle,
}

/// Otherwise the reading would keep the connection open.
impl Drop for Link {
    fn drop(&mut self) {
        self.reading.abort();
    }
}

impl Link {
    /// Says which application this is.
    pub async fn open(pipe: impl Pipe, application: &str) -> Result<Link, Trouble> {
        let (read, write) = tokio::io::split(pipe);
        let (to, frames) = unbounded_channel();
        let reading = tokio::spawn(read_all(read, to)).abort_handle();
        let (to, out) = unbounded_channel();
        tokio::spawn(write_all(write, out));
        let mut link = Link { write: to, frames, early: VecDeque::new(), asked: 0, reading };
        link.send(HANDSHAKE, json!({ "v": 1, "client_id": application }).to_string().as_bytes())?;
        let ready = timeout_at(Instant::now() + PATIENCE, link.next()).await.map_err(|_| Trouble::Lost)??;
        if ready["evt"] == "READY" { Ok(link) } else { Err(refused(&ready["data"])) }
    }

    /// Never waits, so that nothing can stop it halfway: Discord must not get half of a message.
    fn send(&self, kind: u32, body: &[u8]) -> Result<(), Trouble> {
        let mut all = Vec::with_capacity(8 + body.len());
        all.extend(kind.to_le_bytes());
        all.extend((body.len() as u32).to_le_bytes());
        all.extend(body);
        self.write.send(all).map_err(|_| Trouble::Lost)
    }

    async fn next(&mut self) -> Result<Value, Trouble> {
        loop {
            let (kind, body) = self.frames.recv().await.ok_or(Trouble::Lost)?;
            match kind {
                PING => self.send(PONG, &body)?,
                CLOSE => return Err(refused(&serde_json::from_slice(&body).unwrap_or_default())),
                FRAME => return serde_json::from_slice(&body).map_err(|_| Trouble::Lost),
                _ => {}
            }
        }
    }

    /// What Discord reports by itself. Can be dropped halfway without losing anything.
    pub async fn event(&mut self) -> Result<Value, Trouble> {
        match self.early.pop_front() {
            Some(event) => Ok(event),
            None => self.next().await,
        }
    }

    /// Forgets reports that are waiting, if they are about something that is over.
    pub fn forget(&mut self, over: impl Fn(&str) -> bool) {
        self.early.retain(|e| !over(e["evt"].as_str().unwrap_or_default()));
    }

    /// Asks without waiting for the answer. That one comes as an event, and can be told by its `nonce`.
    pub fn tell(&mut self, command: &str, event: Option<&str>, args: Value) -> Result<String, Trouble> {
        self.asked += 1;
        let nonce = self.asked.to_string();
        let mut question = json!({ "cmd": command, "nonce": nonce, "args": args });
        if let Some(event) = event {
            question["evt"] = event.into();
        }
        self.send(FRAME, question.to_string().as_bytes())?;
        Ok(nonce)
    }

    pub async fn ask(&mut self, command: &str, event: Option<&str>, args: Value, patience: Duration) -> Result<Value, Trouble> {
        let nonce = self.tell(command, event, args)?;
        let end = Instant::now() + patience;
        loop {
            let mut answer = timeout_at(end, self.next()).await.map_err(|_| Trouble::Lost)??;
            if answer["nonce"] != nonce.as_str() {
                self.early.push_back(answer);
            } else if answer["evt"] == "ERROR" {
                return Err(refused(&answer["data"]));
            } else {
                return Ok(answer["data"].take());
            }
        }
    }
}

fn refused(data: &Value) -> Trouble {
    Trouble::Refused { code: data["code"].as_i64().unwrap_or(0), message: data["message"].as_str().unwrap_or("no reason given").into() }
}

async fn read_all(mut read: ReadHalf<impl Pipe>, to: UnboundedSender<(u32, Vec<u8>)>) {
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

async fn write_all(mut write: WriteHalf<impl Pipe>, mut out: UnboundedReceiver<Vec<u8>>) {
    while let Some(message) = out.recv().await {
        if write.write_all(&message).await.is_err() {
            return;
        }
    }
}
