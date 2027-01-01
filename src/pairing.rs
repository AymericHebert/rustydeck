//! Which iPads may use the deck, how a new one is added, and which one may edit just now.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::store;

const VERSION: u32 = 1;
const CODE_LASTS: Duration = Duration::from_secs(5 * 60);
const MOST_TRIES: u32 = 5;
const EDITING_LASTS: Duration = Duration::from_secs(15 * 60);
const MOST_DEVICES: usize = 20;

#[derive(Serialize, Deserialize, Default)]
struct Saved {
    version: u32,
    devices: Vec<Device>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Device {
    id: String,
    name: String,
    /// SHA-256 of the key. The key itself is long and random, so this needs no salt and can't be turned back.
    key_hash: String,
    /// Seconds since 1970
    last_seen: u64,
}

struct Code {
    digits: String,
    until: Instant,
    wrong: u32,
}

#[derive(Default)]
struct Inner {
    saved: Saved,
    code: Option<Code>,
    connected: HashMap<String, u32>,
    editing: HashMap<String, Instant>,
    asks_to_edit: HashSet<String>,
}

pub struct Devices {
    file: PathBuf,
    inner: Mutex<Inner>,
}

/// For the PC page.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    id: String,
    name: String,
    connected: bool,
    last_seen: u64,
    asks_to_edit: bool,
    editing_seconds: u64,
}

impl Shown {
    /// An iPad that has not connected since the certificate was made can't trust it yet.
    pub fn last_seen(&self) -> u64 {
        self.last_seen
    }
}

#[derive(Serialize)]
pub struct ShownCode {
    /// Missing when it is locked after too many wrong tries
    pub digits: Option<String>,
    seconds: u64,
}

impl Devices {
    pub fn load(file: PathBuf) -> (Devices, Option<String>) {
        let known =
            |saved: &Saved| (saved.version == VERSION).then_some(()).ok_or_else(|| format!("version {} is not known", saved.version));
        let read = store::read(&file, known);
        let problem = read.as_ref().err().map(|why| format!("{why} Pair your iPad again."));
        let saved = read.ok().flatten().unwrap_or(Saved { version: VERSION, devices: Vec::new() });
        (Devices { file, inner: Mutex::new(Inner { saved, ..Inner::default() }) }, problem)
    }

    // ---- a new iPad

    /// Makes a new code for a new iPad. The old one stops working.
    pub fn make_code(&self, now: Instant) {
        let digits = format!("{:06}", rand::random_range(0..1_000_000));
        self.inner.lock().unwrap().code = Some(Code { digits, until: now + CODE_LASTS, wrong: 0 });
    }

    pub fn forget_code(&self) {
        self.inner.lock().unwrap().code = None;
    }

    pub fn code(&self, now: Instant) -> Option<ShownCode> {
        let inner = self.inner.lock().unwrap();
        let code = inner.code.as_ref().filter(|c| c.until > now)?;
        Some(ShownCode { digits: (code.wrong < MOST_TRIES).then(|| code.digits.clone()), seconds: (code.until - now).as_secs() })
    }

    /// Gives a new iPad its key, if the code is right. The key is never kept here.
    pub fn pair(&self, digits: &str, name: &str, now: Instant) -> Result<String, String> {
        let mut inner = self.inner.lock().unwrap();
        let Some(code) = inner.code.as_mut().filter(|c| c.until > now) else {
            return Err("There is no code to use right now. On the PC, press Add an iPad.".into());
        };
        if code.wrong >= MOST_TRIES {
            return Err("Too many wrong tries. On the PC, make a new code.".into());
        }
        if code.digits != digits {
            code.wrong += 1;
            log::warn!("a wrong pairing code, try {}", code.wrong);
            let left = MOST_TRIES - code.wrong;
            return Err(match left {
                0 => "Too many wrong tries. On the PC, make a new code.".into(),
                1 => "That is not the code. 1 try left.".into(),
                _ => format!("That is not the code. {left} tries left."),
            });
        }
        if inner.saved.devices.len() >= MOST_DEVICES {
            return Err("Too many devices are paired. Remove one on the PC first.".into());
        }
        let key = hex(&rand::random::<[u8; 32]>());
        let id = hex(&rand::random::<[u8; 8]>());
        inner.saved.devices.push(Device { id, name: clean(name), key_hash: hash(&key), last_seen: unix_time() });
        if let Err(e) = store::write(&self.file, &inner.saved) {
            log::error!("saving the paired iPads: {e}");
            inner.saved.devices.pop();
            return Err("The PC could not save the pairing.".into());
        }
        inner.code = None;
        log::info!("paired a new device");
        Ok(key)
    }

    /// Forgets an iPad. Its key stops working at once.
    pub fn remove(&self, id: &str) -> Result<(), String> {
        let mut inner = self.inner.lock().unwrap();
        inner.saved.devices.retain(|d| d.id != id);
        inner.editing.remove(id);
        inner.asks_to_edit.remove(id);
        log::info!("removed a device");
        store::write(&self.file, &inner.saved).map_err(|e| {
            log::error!("saving the paired iPads: {e}");
            "It can't connect any more, but this could not be saved. It may come back after a restart. Try again.".into()
        })
    }

    // ---- paired iPads

    /// Who has this key. Counts as connected until `left`.
    pub fn enter(&self, key: &str) -> Option<String> {
        let hash = hash(key);
        let mut inner = self.inner.lock().unwrap();
        let device = inner.saved.devices.iter_mut().find(|d| d.key_hash == hash)?;
        device.last_seen = unix_time();
        let id = device.id.clone();
        if let Err(e) = store::write(&self.file, &inner.saved) {
            log::warn!("saving the paired iPads: {e}");
        }
        *inner.connected.entry(id.clone()).or_default() += 1;
        Some(id)
    }

    /// Who has this key, for a single request.
    pub fn who_has(&self, key: &str) -> Option<String> {
        let hash = hash(key);
        self.inner.lock().unwrap().saved.devices.iter().find(|d| d.key_hash == hash).map(|d| d.id.clone())
    }

    pub fn left(&self, id: &str) {
        let mut inner = self.inner.lock().unwrap();
        let count = inner.connected.get(id).map_or(0, |n| n.saturating_sub(1));
        if count > 0 {
            inner.connected.insert(id.into(), count);
        } else {
            inner.connected.remove(id);
            inner.asks_to_edit.remove(id);
        }
    }

    pub fn is_paired(&self, id: &str) -> bool {
        self.inner.lock().unwrap().saved.devices.iter().any(|d| d.id == id)
    }

    pub fn anyone_connected(&self) -> bool {
        !self.inner.lock().unwrap().connected.is_empty()
    }

    pub fn list(&self, now: Instant) -> Vec<Shown> {
        let inner = self.inner.lock().unwrap();
        let shown = |d: &Device| Shown {
            id: d.id.clone(),
            name: d.name.clone(),
            connected: inner.connected.contains_key(&d.id),
            last_seen: d.last_seen,
            asks_to_edit: inner.asks_to_edit.contains(&d.id),
            editing_seconds: seconds_left(&inner, &d.id, now),
        };
        inner.saved.devices.iter().map(shown).collect()
    }

    // ---- editing

    pub fn ask_to_edit(&self, id: &str) {
        self.inner.lock().unwrap().asks_to_edit.insert(id.into());
    }

    /// Only the PC page calls this. `false` takes the permission back.
    pub fn allow_editing(&self, id: &str, allow: bool, now: Instant) {
        let mut inner = self.inner.lock().unwrap();
        inner.asks_to_edit.remove(id);
        if allow && inner.saved.devices.iter().any(|d| d.id == id) {
            inner.editing.insert(id.into(), now + EDITING_LASTS);
        } else {
            inner.editing.remove(id);
        }
    }

    /// Until when this iPad may edit. This can be in the past.
    pub fn may_edit_until(&self, id: &str) -> Option<Instant> {
        self.inner.lock().unwrap().editing.get(id).copied()
    }
}

fn seconds_left(inner: &Inner, id: &str, now: Instant) -> u64 {
    inner.editing.get(id).map_or(0, |until| until.saturating_duration_since(now).as_secs())
}

fn hash(key: &str) -> String {
    hex(&Sha256::digest(key))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// The iPad picks its own name, so keep only what is safe and short to show.
fn clean(name: &str) -> String {
    let name: String = name.chars().filter(|c| c.is_alphanumeric() || " -_.()".contains(*c)).take(40).collect();
    if name.trim().is_empty() { "iPad".into() } else { name.trim().into() }
}

pub fn unix_time() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::test_folder;

    fn devices(name: &str) -> (Devices, PathBuf) {
        let file = test_folder(name).join("devices.json");
        (Devices::load(file.clone()).0, file)
    }

    fn digits(devices: &Devices, now: Instant) -> String {
        devices.make_code(now);
        devices.code(now).unwrap().digits.unwrap()
    }

    fn other(digits: &str) -> String {
        format!("{:06}", (digits.parse::<u32>().unwrap() + 1) % 1_000_000)
    }

    #[test]
    fn a_paired_ipad_is_known_after_a_restart_and_its_key_is_not_saved() {
        let (devices, file) = devices("pair");
        let now = Instant::now();
        let code = digits(&devices, now);
        let key = devices.pair(&code, "iPad <script>", now).unwrap();
        assert_eq!(key.len(), 64);
        assert!(!std::fs::read_to_string(&file).unwrap().contains(&key));

        let (again, problem) = Devices::load(file);
        assert_eq!(problem, None);
        let id = again.enter(&key).unwrap();
        assert_eq!(again.list(now)[0].name, "iPad script");
        assert!(again.list(now)[0].connected);
        again.left(&id);
        assert!(!again.anyone_connected());
    }

    #[test]
    fn strangers_are_refused() {
        let (devices, _) = devices("strangers");
        let now = Instant::now();
        assert!(devices.pair("000000", "x", now).is_err(), "no code was asked for");
        let code = digits(&devices, now);
        assert!(devices.pair("", "x", now).is_err());
        let key = devices.pair(&code, "x", now).unwrap();
        assert!(devices.pair(&code, "x", now).is_err(), "a code works once");
        for wrong in ["", "abc", &key[1..], &key.to_uppercase(), &hash(&key)] {
            assert!(devices.enter(wrong).is_none(), "{wrong:?} should be refused");
        }
    }

    #[test]
    fn a_code_expires_and_locks() {
        let (devices, _) = devices("code");
        let now = Instant::now();
        let code = digits(&devices, now);
        assert!(devices.pair(&code, "x", now + CODE_LASTS).is_err(), "expired");

        let code = digits(&devices, now);
        for _ in 0..MOST_TRIES {
            assert!(devices.pair(&other(&code), "x", now).is_err());
        }
        assert!(devices.pair(&code, "x", now).is_err(), "locked, even for the right code");
        assert!(devices.code(now).unwrap().digits.is_none());
        let code = digits(&devices, now);
        assert!(devices.pair(&code, "x", now).is_ok(), "a new code works");

        digits(&devices, now);
        devices.forget_code();
        assert!(devices.code(now).is_none());
    }

    #[test]
    fn a_removed_ipad_is_refused_also_after_a_restart() {
        let (devices, file) = devices("remove");
        let now = Instant::now();
        let keys: Vec<_> = (0..2).map(|_| devices.pair(&digits(&devices, now), "x", now).unwrap()).collect();
        let id = devices.enter(&keys[0]).unwrap();
        devices.remove(&id).unwrap();
        assert!(!devices.is_paired(&id));
        for devices in [devices, Devices::load(file).0] {
            assert!(devices.enter(&keys[0]).is_none());
            assert!(devices.enter(&keys[1]).is_some());
        }
    }

    #[test]
    fn editing_lasts_15_minutes_and_only_for_one_ipad() {
        let (devices, _) = devices("editing");
        let now = Instant::now();
        let ids: Vec<_> = (0..2).map(|_| devices.enter(&devices.pair(&digits(&devices, now), "x", now).unwrap()).unwrap()).collect();
        let may_edit = |id: &str, now| devices.may_edit_until(id).is_some_and(|until| until > now);
        assert!(!may_edit(&ids[0], now));
        devices.ask_to_edit(&ids[0]);
        assert!(devices.list(now)[0].asks_to_edit);
        assert!(!may_edit(&ids[0], now), "asking is not enough");
        devices.allow_editing(&ids[0], true, now);
        assert_eq!(devices.list(now)[0].editing_seconds, 15 * 60);
        assert!(!may_edit(&ids[1], now));
        assert!(!may_edit(&ids[0], now + EDITING_LASTS));
        devices.allow_editing(&ids[0], false, now);
        assert!(!may_edit(&ids[0], now));
        devices.allow_editing("unknown", true, now);
        assert!(!may_edit("unknown", now));
    }

    #[test]
    fn an_unreadable_file_lets_nobody_in() {
        let (_, file) = devices("unreadable");
        std::fs::write(&file, "[]").unwrap();
        let (devices, problem) = Devices::load(file);
        assert!(problem.unwrap().contains("Pair your iPad again"));
        assert!(devices.list(Instant::now()).is_empty());
    }
}
