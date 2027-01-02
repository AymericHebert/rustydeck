//! The temperature of the processor. Windows doesn't tell it to normal programs, and rustydeck installs no driver.
//! So it asks a program that the owner already has: Argus first, then LibreHardwareMonitor. Without them there is no temperature.

mod argus;
mod monitor;

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::state::App;
use crate::stats::{Gauge, PATIENCE};
use crate::watching::Watching;
use argus::Argus;
use monitor::Monitor;

const EVERY: Duration = Duration::from_secs(2);
/// The owner may just be switching it on in the other program, so look often at first.
const AGAIN: Duration = Duration::from_secs(8);
const AGAIN_LATER: Duration = Duration::from_secs(60);
const OFTEN: u32 = 10;
/// Older than this says nothing about now.
const FRESH: Duration = Duration::from_secs(10);

type Found = Option<(f64, Instant)>;

/// What was found, and nothing at all before the first look has ended.
#[derive(Default)]
pub struct Temperature(Mutex<Option<Found>>);

impl Temperature {
    /// In degrees Celsius. The outer `None` says that nobody has looked yet, the inner one that nothing tells.
    pub fn now(&self) -> Option<Option<f64>> {
        let found = *self.0.lock().unwrap();
        found.map(|f| f.filter(|(_, at)| at.elapsed() < FRESH).map(|(degrees, _)| degrees))
    }
}

/// Where the temperature comes from. It stays open while somebody looks.
enum Source {
    Argus(Argus),
    Monitor(Monitor),
}

impl Source {
    /// Gives the first source that has a temperature, and that temperature.
    fn find() -> Option<(Source, f64)> {
        let argus = Argus::open().and_then(|mut a| a.degrees().map(|d| (Source::Argus(a), d)));
        argus.or_else(|| Monitor::find().map(|(m, d)| (Source::Monitor(m), d)))
    }

    fn degrees(&mut self) -> Option<f64> {
        match self {
            Source::Argus(argus) => argus.degrees(),
            Source::Monitor(monitor) => monitor.degrees(),
        }
    }

    fn name(&self) -> &'static str {
        match self {
            Source::Argus(_) => "Argus",
            Source::Monitor(_) => "LibreHardwareMonitor",
        }
    }
}

pub fn watch(app: &Arc<App>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut source: Option<Source> = None;
        let mut said = None;
        let mut tries = 0;
        let idle = |w: &Watching| !w.gauges().contains(&Gauge::CpuTemperature);
        loop {
            if idle(&app.watching) {
                *app.temperature.0.lock().unwrap() = None;
            }
            app.watching.wait_while(idle, PATIENCE, || {
                source = None;
                tries = 0;
            });
            let degrees = source.as_mut().and_then(Source::degrees).or_else(|| {
                let (found, degrees) = Source::find()?;
                source = Some(found);
                Some(degrees)
            });
            if degrees.is_none() {
                source = None;
            }
            let name = source.as_ref().map(Source::name);
            if said != Some(name) {
                log::info!("the processor's temperature comes from {}", name.unwrap_or("nowhere"));
                said = Some(name);
            }
            *app.temperature.0.lock().unwrap() = Some(degrees.map(|d| (d, Instant::now())));
            tries = if degrees.is_some() { 0 } else { tries + 1 };
            std::thread::sleep(match tries {
                0 => EVERY,
                1..OFTEN => AGAIN,
                _ => AGAIN_LATER,
            });
        }
    });
}

/// Whether a number can be the temperature of a processor that runs.
fn is_likely(degrees: f64) -> bool {
    (1.0..=125.0).contains(&degrees)
}
