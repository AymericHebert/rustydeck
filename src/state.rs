//! What the PC page shows: who is connected, and what each iPad test page reported.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::cert::Certificate;

pub struct App {
    pub name: Option<String>,
    pub port: u16,
    /// The `https` address is missing if the certificate could not be made or the port is taken.
    pub secure: Option<Secure>,
    /// Stands in for the pairing key of Phase 2, to see whether it survives on the Home Screen. It protects nothing yet.
    pub test_key: String,
    pub visitors: Visitors,
}

pub struct Secure {
    pub port: u16,
    pub certificate: Certificate,
}

/// What a test page found out on the iPad. Everything here comes from a device that is not paired: show it, never trust it.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    id: String,
    first_seen: u64,
    visits: u32,
    home_screen: bool,
    full_screen: bool,
    secure: bool,
    address: String,
    key_in_address: bool,
    key_saved: bool,
    reconnections: u32,
    browser: String,
    screen: String,
    delay: Option<Delay>,
    video: Option<Video>,
    wake_lock: bool,
    service_worker: bool,
    web_codecs: bool,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Delay {
    count: u32,
    median: f64,
    p95: f64,
    max: f64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Video {
    state: String,
    frames: u32,
    dropped: u32,
    fps: f64,
    size: String,
    codec: String,
}

impl Report {
    fn sensible(&self) -> bool {
        let texts = [&self.id, &self.address, &self.browser, &self.screen];
        let video = self.video.iter().flat_map(|v| [&v.state, &v.size, &v.codec]);
        !self.id.is_empty() && texts.into_iter().chain(video).all(|t| t.len() <= 400)
    }
}

#[derive(Serialize)]
pub struct Visitor {
    #[serde(flatten)]
    report: Report,
    connected: bool,
    /// Seconds since 1970
    last_seen: u64,
}

struct Entry {
    report: Report,
    connections: u32,
    last_seen: u64,
}

#[derive(Default)]
pub struct Visitors(Mutex<HashMap<String, Entry>>);

impl Visitors {
    const MOST: usize = 12;

    /// Takes a report over a connection. `known` is the page this connection already reported as.
    pub fn report(&self, report: Report, known: &mut Option<String>) {
        if !report.sensible() || known.as_ref().is_some_and(|id| *id != report.id) {
            return;
        }
        let mut all = self.0.lock().unwrap();
        if !all.contains_key(&report.id) && all.len() >= Self::MOST {
            let oldest = all.iter().filter(|(_, e)| e.connections == 0).min_by_key(|(_, e)| e.last_seen).map(|(id, _)| id.clone());
            let Some(oldest) = oldest else { return };
            all.remove(&oldest);
        }
        let id = report.id.clone();
        let entry = all.entry(id.clone()).or_insert_with(|| Entry { report: report.clone(), connections: 0, last_seen: 0 });
        entry.report = report;
        entry.last_seen = now();
        if known.is_none() {
            entry.connections += 1;
            *known = Some(id);
        }
    }

    pub fn left(&self, known: Option<String>) {
        let Some(id) = known else { return };
        if let Some(entry) = self.0.lock().unwrap().get_mut(&id) {
            entry.connections = entry.connections.saturating_sub(1);
            entry.last_seen = now();
        }
    }

    pub fn list(&self) -> Vec<Visitor> {
        let all = self.0.lock().unwrap();
        let mut list: Vec<_> =
            all.values().map(|e| Visitor { report: e.report.clone(), connected: e.connections > 0, last_seen: e.last_seen }).collect();
        list.sort_by(|a, b| (b.connected, b.last_seen, &b.report.id).cmp(&(a.connected, a.last_seen, &a.report.id)));
        list
    }
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

#[cfg(test)]
pub fn example_report(id: &str) -> Report {
    serde_json::from_value(serde_json::json!({
        "id": id, "firstSeen": 1, "visits": 1, "homeScreen": true, "fullScreen": true, "secure": false, "address": "a.local:47800",
        "keyInAddress": true, "keySaved": true, "reconnections": 0, "browser": "Safari", "screen": "1x1", "delay": null, "video": null,
        "wakeLock": false, "serviceWorker": false, "webCodecs": false
    }))
    .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_is_connected_until_its_last_connection_ends() {
        let visitors = Visitors::default();
        let (mut first, mut second) = (None, None);
        visitors.report(example_report("a"), &mut first);
        visitors.report(example_report("a"), &mut first);
        visitors.report(example_report("a"), &mut second);
        visitors.left(first);
        assert!(visitors.list()[0].connected);
        visitors.left(second);
        assert!(!visitors.list()[0].connected);
        assert_eq!(visitors.list().len(), 1);
    }

    #[test]
    fn strangers_cannot_fill_the_memory() {
        let visitors = Visitors::default();
        for i in 0..100 {
            let mut known = None;
            visitors.report(example_report(&i.to_string()), &mut known);
            visitors.left(known);
        }
        assert_eq!(visitors.list().len(), Visitors::MOST);

        let mut long = example_report("long");
        long.browser = "x".repeat(401);
        let mut known = None;
        visitors.report(long, &mut known);
        assert!(known.is_none());
    }
}
