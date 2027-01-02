//! What the owner sends back. No names, numbers of accounts, keys or texts of a call may ever get into it.

use std::collections::BTreeSet;
use std::path::PathBuf;

use serde_json::Value;

pub struct Report {
    file: Option<PathBuf>,
    pub text: String,
}

#[derive(Clone, Copy)]
pub enum Sign {
    Yes,
    No,
    Note,
}

impl Report {
    pub fn new(file: Option<PathBuf>) -> Self {
        Self { file, text: String::new() }
    }

    /// Also on the screen. The file is written each time, so that closing the window early loses nothing.
    pub fn add(&mut self, sign: Sign, line: &str) {
        let sign = match sign {
            Sign::Yes => "[yes] ",
            Sign::No => "[NO]  ",
            Sign::Note => "      ",
        };
        let line = format!("{sign}{}", without_numbers(line));
        println!("  {line}");
        self.text += &line;
        self.text += "\r\n";
        if let Some(file) = &self.file {
            let _ = std::fs::write(file, &self.text);
        }
    }

    pub fn title(&mut self, line: &str) {
        println!();
        self.text += "\r\n";
        self.add(Sign::Note, &format!("== {line} =="));
    }

    pub fn check(&mut self, good: bool, line: &str) {
        self.add(if good { Sign::Yes } else { Sign::No }, line);
    }
}

/// Discord's messages can hold the numbers of accounts and channels, which have 17 digits or more.
fn without_numbers(text: &str) -> String {
    let mut out = String::new();
    let mut digits = String::new();
    for c in text.chars().chain(['\0']) {
        if c.is_ascii_digit() {
            digits.push(c);
            continue;
        }
        out += if digits.len() >= 15 { "(number)" } else { &digits };
        digits.clear();
        if c != '\0' {
            out.push(c);
        }
    }
    out
}

/// Which fields there are, and on or off where that is all they say. Never a text or a number.
pub fn fields(value: &Value) -> BTreeSet<String> {
    let mut all = BTreeSet::new();
    walk(value, "", &mut all);
    all
}

fn walk(value: &Value, path: &str, all: &mut BTreeSet<String>) {
    let what = match value {
        Value::Object(inside) => {
            for (name, value) in inside {
                walk(value, &if path.is_empty() { name.clone() } else { format!("{path}.{name}") }, all);
            }
            return;
        }
        Value::Bool(on) => on.to_string(),
        Value::Null => "nothing".into(),
        Value::String(text) if text.is_empty() => "empty".into(),
        Value::String(_) => "text".into(),
        Value::Number(_) => "number".into(),
        Value::Array(list) => if list.is_empty() { "empty list" } else { "list" }.into(),
    };
    all.insert(format!("{path}={what}"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_personal() {
        assert_eq!(without_numbers("4006: user 190320984123768832 is gone"), "4006: user (number) is gone");
        assert_eq!(without_numbers("190320984123768832"), "(number)");
        let person = serde_json::json!({ "nick": "Mira", "volume": 110, "voice_state": { "self_mute": true }, "pan": [1] });
        assert_eq!(
            fields(&person).into_iter().collect::<Vec<_>>(),
            ["nick=text", "pan=list", "voice_state.self_mute=true", "volume=number"]
        );
    }
}
