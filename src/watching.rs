//! Who looks at what right now. Nothing on the PC is measured while nobody looks.

use std::collections::{BTreeSet, HashMap};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

use serde::Deserialize;
use tokio::sync::Notify;

use crate::stats::Gauge;

/// What one page shows at this moment.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
pub struct Wanted {
    pub gauges: BTreeSet<Gauge>,
    pub media: bool,
    /// How loud everything in rustymix is
    #[serde(default)]
    pub mixer: bool,
    /// And the apps that play there
    #[serde(default)]
    pub apps: bool,
}

#[derive(Default)]
struct Inside {
    last: u64,
    wanted: HashMap<u64, Wanted>,
    /// Goes up when something may have changed, so that the threads look at once
    moved: u64,
}

#[derive(Default)]
pub struct Watching {
    inside: Mutex<Inside>,
    moved: Condvar,
    /// The same for the connection with rustymix, which is no thread
    pub mixer_moved: Notify,
}

impl Watching {
    pub fn new_watcher(&self) -> Watcher<'_> {
        let mut inside = self.inside.lock().unwrap();
        inside.last += 1;
        Watcher { watching: self, number: inside.last }
    }

    pub fn gauges(&self) -> BTreeSet<Gauge> {
        self.inside.lock().unwrap().wanted.values().flat_map(|w| w.gauges.iter().copied()).collect()
    }

    pub fn media(&self) -> bool {
        self.inside.lock().unwrap().wanted.values().any(|w| w.media)
    }

    /// Whether anybody looks at rustymix's volumes, and at its apps.
    pub fn mixer(&self) -> (bool, bool) {
        let inside = self.inside.lock().unwrap();
        (inside.wanted.values().any(|w| w.mixer), inside.wanted.values().any(|w| w.apps))
    }

    /// Makes every thread look again now.
    pub fn nudge(&self) {
        self.inside.lock().unwrap().moved += 1;
        self.moved.notify_all();
        self.mixer_moved.notify_one();
    }

    /// Waits for this long, or until someone looks at something else, or for a nudge.
    pub fn wait(&self, at_most: Duration) {
        let inside = self.inside.lock().unwrap();
        let before = inside.moved;
        drop(self.moved.wait_timeout_while(inside, at_most, |i| i.moved == before));
    }

    /// Waits while `idle`. Calls `rest` once if that takes longer than `patience`.
    pub fn wait_while(&self, idle: impl Fn(&Watching) -> bool, patience: Duration, rest: impl FnOnce()) {
        let start = Instant::now();
        let mut rest = Some(rest);
        while idle(self) {
            match patience.checked_sub(start.elapsed()).filter(|_| rest.is_some()) {
                Some(left) => self.wait(left),
                None => {
                    if let Some(rest) = rest.take() {
                        rest();
                    }
                    self.wait(Duration::from_secs(60));
                }
            }
        }
    }
}

/// One connection. What it wanted is forgotten when it ends.
pub struct Watcher<'a> {
    watching: &'a Watching,
    number: u64,
}

impl Watcher<'_> {
    pub fn wants(&self, wanted: Wanted) {
        self.watching.inside.lock().unwrap().wanted.insert(self.number, wanted);
        self.watching.nudge();
    }
}

impl Drop for Watcher<'_> {
    fn drop(&mut self) {
        self.watching.inside.lock().unwrap().wanted.remove(&self.number);
        self.watching.nudge();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_wanted_ends_with_the_connection() {
        let watching = Watching::default();
        let one = watching.new_watcher();
        let two = watching.new_watcher();
        one.wants(Wanted { gauges: [Gauge::Cpu, Gauge::Gpu].into(), mixer: true, ..Wanted::default() });
        two.wants(Wanted { gauges: [Gauge::Cpu, Gauge::Memory].into(), media: true, mixer: true, apps: true });
        assert_eq!(watching.gauges(), [Gauge::Cpu, Gauge::Gpu, Gauge::Memory].into());
        assert!(watching.media());
        assert_eq!(watching.mixer(), (true, true));
        drop(two);
        assert_eq!(watching.gauges(), [Gauge::Cpu, Gauge::Gpu].into());
        assert!(!watching.media());
        assert_eq!(watching.mixer(), (true, false));
        one.wants(Wanted::default());
        assert!(watching.gauges().is_empty());
    }

    #[test]
    fn resting_happens_once_and_looking_again_ends_the_wait() {
        let watching = Watching::default();
        let rested = Mutex::new(0);
        std::thread::scope(|s| {
            s.spawn(|| watching.wait_while(|w| !w.media(), Duration::from_millis(20), || *rested.lock().unwrap() += 1));
            std::thread::sleep(Duration::from_millis(200));
            let watcher = watching.new_watcher();
            watcher.wants(Wanted { media: true, ..Wanted::default() });
            std::thread::sleep(Duration::from_millis(100));
        });
        assert_eq!(*rested.lock().unwrap(), 1);
    }
}
