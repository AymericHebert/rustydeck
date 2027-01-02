//! Which program is in front on the PC, so that its page can come up by itself.
//! The name stays on the PC. An iPad hears only which page belongs to it.

use std::sync::Arc;
use std::time::Duration;

use crate::platform;
use crate::state::App;

const EVERY: Duration = Duration::from_millis(300);

/// The program in front, as the pages need it.
#[derive(Default)]
pub struct Front {
    /// Goes up with every change of the program
    pub number: u64,
    pub program: Option<String>,
}

/// Windows passes through other windows on its way to a new one, so a program counts from its second look.
#[derive(Default)]
struct Settled {
    last: Option<String>,
    now: Option<String>,
}

impl Settled {
    /// Gives the program if another one is in front now. `None` is the taskbar, the Start menu and so on: they change nothing.
    fn look(&mut self, seen: Option<String>) -> Option<String> {
        let seen = seen?;
        let twice = self.last.as_ref() == Some(&seen);
        self.last = Some(seen.clone());
        if !twice || self.now.as_ref() == Some(&seen) {
            return None;
        }
        self.now = Some(seen.clone());
        Some(seen)
    }
}

pub fn watch(app: &Arc<App>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut settled = Settled::default();
        loop {
            std::thread::sleep(EVERY);
            if !app.devices.anyone_connected() || !app.deck.is_automatic() {
                settled = Settled::default();
                continue;
            }
            if let Some(program) = settled.look(platform::program_in_front()) {
                let mut front = app.front.lock().unwrap();
                front.number += 1;
                front.program = Some(program);
                drop(front);
                app.tell_everyone();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_counts_when_it_stays() {
        let mut settled = Settled::default();
        let mut look = |seen: &str| settled.look((!seen.is_empty()).then(|| seen.to_owned()));
        assert_eq!(look("a"), None);
        assert_eq!(look("a"), Some("a".into()));
        assert_eq!(look("a"), None);
        assert_eq!(look("b"), None, "only passing by");
        assert_eq!(look("c"), None);
        assert_eq!(look(""), None, "the Start menu");
        assert_eq!(look("c"), Some("c".into()));
        assert_eq!(look("a"), None);
        assert_eq!(look("c"), None);
        assert_eq!(look("c"), None, "it never left");
    }
}
