//! What a tile can do on the PC. Actions come from the saved deck only. An iPad sends the ID of one.

use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::{keys, platform};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "lowercase")]
pub enum Action {
    /// Opens a program, file, folder or website.
    Open {
        target: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        arguments: String,
    },
    /// Brings a program to the front, such as `notepad.exe`. If it isn't open yet, opens `open` and waits for its window.
    Switch {
        program: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        open: String,
    },
    /// Presses keys together, such as `Ctrl+Shift+S`.
    Keys {
        keys: String,
    },
    Text {
        text: String,
    },
    Wait {
        ms: u32,
    },
    /// One step after the other. Stops at the first that fails.
    Macro {
        steps: Vec<Action>,
    },
    System {
        what: System,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum System {
    Lock,
    Sleep,
    Restart,
    ShutDown,
    Screenshot,
    ShowDesktop,
    VolumeUp,
    VolumeDown,
    Mute,
}

/// Why something didn't work. `reason` has to fit on a tile. `more` is shown below the pages.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Failure {
    pub reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub more: Option<String>,
}

pub type Done = Result<(), Failure>;

pub fn failed<T>(reason: &str) -> Result<T, Failure> {
    Err(Failure { reason: reason.into(), more: None })
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn explained<T>(reason: &str, more: String) -> Result<T, Failure> {
    Err(Failure { reason: reason.into(), more: Some(more) })
}

const LONGEST_TARGET: usize = 2000;
const LONGEST_TEXT: usize = 5000;
const MOST_STEPS: usize = 50;
const LONGEST_WAIT: u32 = 60_000;
const VOLUME_STEP: f32 = 0.05;

/// How long a program may take to show its window
const TO_OPEN: Duration = Duration::from_secs(10);
/// A new window needs a moment before it takes keys
const TO_SETTLE: Duration = Duration::from_millis(400);

impl Action {
    pub fn check(&self) -> Result<(), String> {
        let short = |text: &str, most: usize| {
            let good = !text.trim().is_empty() && text.chars().count() <= most;
            good.then_some(()).ok_or("something is empty or too long".to_string())
        };
        match self {
            Action::Open { target, arguments } => {
                short(target, LONGEST_TARGET)?;
                if arguments.len() > LONGEST_TARGET { Err("the arguments are too long".into()) } else { Ok(()) }
            }
            Action::Switch { program, open } => {
                short(program, 260)?;
                if open.len() > LONGEST_TARGET { Err("the program to open is too long".into()) } else { Ok(()) }
            }
            Action::Keys { keys } => keys::parse(keys).map(|_| ()),
            Action::Text { text } => short(text, LONGEST_TEXT),
            Action::Wait { ms } => {
                if *ms <= LONGEST_WAIT {
                    Ok(())
                } else {
                    Err("a wait is longer than a minute".into())
                }
            }
            Action::Macro { steps } => {
                if steps.is_empty() || steps.len() > MOST_STEPS {
                    return Err(format!("a macro has 1 to {MOST_STEPS} steps"));
                }
                if steps.iter().any(|s| matches!(s, Action::Macro { .. }) || s.needs_a_yes()) {
                    return Err("a macro can't hold another macro, or turn the PC off".into());
                }
                steps.iter().try_for_each(Action::check)
            }
            Action::System { .. } => Ok(()),
        }
    }

    /// The iPad has to ask the owner first.
    pub fn needs_a_yes(&self) -> bool {
        matches!(self, Action::System { what: System::Restart | System::ShutDown })
    }

    fn works_when_locked(&self) -> bool {
        matches!(self, Action::System { what: System::VolumeUp | System::VolumeDown | System::Mute | System::Sleep })
    }

    /// Does it, and waits until it is done. Two actions never press keys at the same time.
    pub fn run(&self) -> Done {
        if self.works_when_locked() {
            return self.act();
        }
        let _turn = turn()?;
        self.act()
    }

    fn act(&self) -> Done {
        // Checked before every step: the PC may get locked in the middle of a macro
        if !self.works_when_locked()
            && let Some(why) = platform::locked()
        {
            return failed(why);
        }
        match self {
            Action::Open { target, arguments } => platform::open_target(target, arguments),
            Action::Switch { program, open } => switch(program, open),
            Action::Keys { keys } => press(keys),
            Action::Text { text } => platform::type_text(text),
            Action::Wait { ms } => {
                std::thread::sleep(Duration::from_millis((*ms).into()));
                Ok(())
            }
            Action::Macro { steps } => steps.iter().try_for_each(Action::act),
            Action::System { what } => match what {
                System::Lock => platform::lock(),
                System::Sleep => platform::sleep(),
                System::Restart => platform::shut_down(true),
                System::ShutDown => platform::shut_down(false),
                System::Screenshot => press("Win+PrintScreen"),
                System::ShowDesktop => press("Win+D"),
                System::VolumeUp => change_volume(VOLUME_STEP),
                System::VolumeDown => change_volume(-VOLUME_STEP),
                System::Mute => {
                    let volume = platform::volume().ok_or(no_sound())?;
                    platform::set_muted(!volume.muted)
                }
            },
        }
    }
}

fn turn() -> Result<MutexGuard<'static, ()>, Failure> {
    static ACTING: Mutex<()> = Mutex::new(());
    let start = Instant::now();
    loop {
        // A panic in an earlier action leaves nothing behind that matters here
        ACTING.clear_poison();
        match ACTING.try_lock() {
            Ok(turn) => return Ok(turn),
            Err(_) if start.elapsed() > Duration::from_secs(1) => return failed("Still busy"),
            Err(_) => std::thread::sleep(Duration::from_millis(10)),
        }
    }
}

fn press(keys: &str) -> Done {
    match keys::parse(keys) {
        Ok(keys) => platform::press(&keys),
        Err(_) => failed("Wrong shortcut"),
    }
}

fn switch(program: &str, open: &str) -> Done {
    if platform::bring_to_front(program)? {
        return Ok(());
    }
    if open.is_empty() {
        return failed("Not open");
    }
    platform::open_target(open, "")?;
    let start = Instant::now();
    let mut last = failed("No window came");
    while start.elapsed() < TO_OPEN {
        std::thread::sleep(Duration::from_millis(150));
        match platform::bring_to_front(program) {
            Ok(true) => {
                std::thread::sleep(TO_SETTLE);
                return Ok(());
            }
            Ok(false) => {}
            Err(why) => last = Err(why),
        }
    }
    last
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Volume {
    /// 0 to 1
    pub level: f32,
    pub muted: bool,
}

pub fn no_sound() -> Failure {
    Failure { reason: "No sound device".into(), more: None }
}

fn change_volume(by: f32) -> Done {
    let volume = platform::volume().ok_or(no_sound())?;
    platform::set_volume((volume.level + by).clamp(0.0, 1.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn from(text: &str) -> Result<Action, String> {
        serde_json::from_str::<Action>(text).map_err(|e| e.to_string()).and_then(|a| a.check().map(|()| a))
    }

    #[test]
    fn what_may_be_saved() {
        for good in [
            r#"{"do":"open","target":"https://example.com"}"#,
            r#"{"do":"switch","program":"notepad.exe"}"#,
            r#"{"do":"keys","keys":"Ctrl+C"}"#,
            r#"{"do":"system","what":"shut-down"}"#,
            r#"{"do":"macro","steps":[{"do":"open","target":"a.exe"},{"do":"wait","ms":500},{"do":"text","text":"Hi"}]}"#,
        ] {
            let action = from(good).unwrap();
            assert_eq!(from(&serde_json::to_string(&action).unwrap()), Ok(action));
        }
        for wrong in [
            r#"{"do":"open","target":" "}"#,
            r#"{"do":"keys","keys":"Ctrl+Nothing"}"#,
            r#"{"do":"wait","ms":60001}"#,
            r#"{"do":"macro","steps":[]}"#,
            r#"{"do":"macro","steps":[{"do":"macro","steps":[{"do":"wait","ms":1}]}]}"#,
            r#"{"do":"macro","steps":[{"do":"system","what":"restart"}]}"#,
            r#"{"do":"format","what":"c"}"#,
        ] {
            assert!(from(wrong).is_err(), "{wrong} should be refused");
        }
    }

    #[test]
    fn only_turning_the_pc_off_needs_a_yes() {
        assert!(from(r#"{"do":"system","what":"restart"}"#).unwrap().needs_a_yes());
        assert!(from(r#"{"do":"system","what":"shut-down"}"#).unwrap().needs_a_yes());
        assert!(!from(r#"{"do":"system","what":"sleep"}"#).unwrap().needs_a_yes());
    }
}
