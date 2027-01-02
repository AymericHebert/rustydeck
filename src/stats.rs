//! How busy the PC is. Measured once a second, and only what somebody looks at.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::platform::Meter;
use crate::state::App;

const EVERY: Duration = Duration::from_secs(1);
/// Most numbers are a difference between two looks. The first two are close together, so that the tiles don't stay empty.
const FIRST: Duration = Duration::from_millis(300);
/// Swiping to another page and back doesn't start everything again.
pub const PATIENCE: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Gauge {
    Cpu,
    CpuTemperature,
    Memory,
    Gpu,
    GpuTemperature,
    GpuMemory,
    Download,
    Upload,
}

/// Percents, degrees Celsius, gigabytes or megabits per second.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Reading {
    pub value: f64,
    /// How much there is at most, if that differs between PCs
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
}

impl From<f64> for Reading {
    /// One digit behind the point is more than anyone reads.
    fn from(value: f64) -> Reading {
        Reading { value: tenths(value), max: None }
    }
}

impl Reading {
    /// Windows counts a gigabyte as 1024 × 1024 × 1024 bytes.
    pub fn memory(used: u64, all: u64) -> Reading {
        let gigabytes = |bytes: u64| tenths(bytes as f64 / f64::from(1 << 30));
        Reading { value: gigabytes(used), max: Some(gigabytes(all)) }
    }
}

fn tenths(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

/// A gauge without a number is one that this PC doesn't have, or doesn't tell.
pub type Readings = BTreeMap<Gauge, Option<Reading>>;

/// The last look at the PC.
#[derive(Default)]
pub struct Stats {
    /// Goes up with every look
    pub number: u64,
    pub readings: Readings,
}

impl Stats {
    /// What one page wants to know, if all of it has been measured.
    pub fn of(&self, gauges: &BTreeSet<Gauge>) -> Option<Readings> {
        let found: Readings = gauges.iter().filter_map(|g| self.readings.get(g).map(|r| (*g, *r))).collect();
        (!found.is_empty()).then_some(found)
    }
}

pub fn watch(app: &Arc<App>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut meter: Option<Meter> = None;
        loop {
            let idle = |w: &crate::watching::Watching| w.gauges().is_empty();
            if idle(&app.watching) {
                // Old numbers must not look like new ones later
                app.stats.lock().unwrap().readings.clear();
                app.watching.wait_while(idle, PATIENCE, || meter = None);
            }
            let wanted = app.watching.gauges();
            if wanted.is_empty() {
                continue;
            }
            let fresh = meter.is_none();
            let meter = meter.get_or_insert_with(Meter::new);
            let mut readings = meter.read(&wanted);
            // This one takes a while to find, and until then the pages hear nothing of it
            if let Some(degrees) = app.temperature.now().filter(|_| wanted.contains(&Gauge::CpuTemperature)) {
                readings.insert(Gauge::CpuTemperature, degrees.map(Reading::from));
            }
            let missing = wanted.iter().any(|g| *g != Gauge::CpuTemperature && readings.get(g).is_none_or(Option::is_none));
            if fresh && missing {
                std::thread::sleep(FIRST);
                continue;
            }
            for gauge in wanted.into_iter().filter(|g| *g != Gauge::CpuTemperature) {
                readings.entry(gauge).or_default();
            }
            {
                let mut stats = app.stats.lock().unwrap();
                stats.number += 1;
                stats.readings = readings;
            }
            app.tell_everyone();
            std::thread::sleep(EVERY);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_are_short_and_a_missing_one_is_said() {
        let stats = Stats {
            number: 1,
            readings: [
                (Gauge::Cpu, Some(12.3456.into())),
                (Gauge::CpuTemperature, None),
                (Gauge::Memory, Some(Reading::memory(15 << 29, 32 << 30))),
            ]
            .into(),
        };
        let sent =
            serde_json::to_string(&stats.of(&[Gauge::Cpu, Gauge::CpuTemperature, Gauge::Memory, Gauge::Gpu].into()).unwrap()).unwrap();
        assert_eq!(sent, r#"{"cpu":{"value":12.3},"cpu-temperature":null,"memory":{"value":7.5,"max":32.0}}"#);
        assert!(stats.of(&[Gauge::Gpu].into()).is_none(), "nothing is known about it yet");
    }
}
