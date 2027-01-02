//! Argus, a task manager that AI programs can ask about the PC. `Argus.exe --mcp` answers lines of JSON (MCP) on its own pipes.
//! What its tools are called and how their answers look isn't written down anywhere, so this reads what Argus says about itself.
//! It only ever uses a tool that reads.

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::is_likely;
use crate::platform;

const PROGRAM: &str = "Argus.exe";
const TO_ANSWER: Duration = Duration::from_secs(5);
const LONGEST_LINE: u64 = 4 * 1024 * 1024;
/// How many of its tools to try
const MOST_TRIES: usize = 4;

/// Ends with its conversation, so that no Argus stays behind.
struct Running(Child);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

pub struct Argus {
    talk: Conversation,
    /// The tools worth asking, the best first. Only one as soon as it has given a temperature.
    tools: Vec<String>,
    sure: bool,
    _running: Running,
}

impl Argus {
    /// Only if Argus is open anyway: rustydeck doesn't start other programs by itself.
    pub fn open() -> Option<Argus> {
        let path = platform::running(PROGRAM)?;
        let mut command = Command::new(path);
        command.arg("--mcp").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        platform::without_a_window(&mut command);
        let mut running = Running(command.spawn().map_err(|e| log::info!("Argus did not start: {}", e.kind())).ok()?);
        let (answers, questions) = (running.0.stdout.take()?, running.0.stdin.take()?);
        let mut talk = Conversation::new(answers, questions);
        let tools = talk.tools().or_else(|| {
            log::info!("Argus doesn't answer. Its access for AI may be off");
            None
        })?;
        Some(Argus { talk, tools, sure: false, _running: running })
    }

    pub fn degrees(&mut self) -> Option<f64> {
        for tool in self.tools.clone() {
            let Some(answer) = self.talk.ask("tools/call", json!({ "name": tool, "arguments": {} })) else { break };
            if let Some(degrees) = in_answer(&answer) {
                self.tools = vec![tool];
                self.sure = true;
                return Some(degrees);
            }
            if !self.sure {
                // Names only, for finding out why. The numbers are nobody's business
                log::info!("Argus has no temperature in {tool:?}, only: {}", names(&answer));
            }
        }
        None
    }
}

/// JSON-RPC, one message on each line.
struct Conversation {
    answers: Receiver<Value>,
    questions: Box<dyn Write + Send>,
    last: u64,
}

impl Conversation {
    fn new(answers: impl Read + Send + 'static, questions: impl Write + Send + 'static) -> Conversation {
        let (give, take) = mpsc::channel();
        std::thread::spawn(move || {
            let mut answers = BufReader::new(answers);
            loop {
                let mut line = Vec::new();
                match (&mut answers).take(LONGEST_LINE).read_until(b'\n', &mut line) {
                    Ok(1..) => {}
                    _ => return,
                }
                // Other lines are not for us
                if let Ok(message) = serde_json::from_slice(&line)
                    && give.send(message).is_err()
                {
                    return;
                }
            }
        });
        Conversation { answers: take, questions: Box::new(questions), last: 0 }
    }

    fn say(&mut self, mut message: Value) -> Option<()> {
        message["jsonrpc"] = "2.0".into();
        writeln!(self.questions, "{message}").and_then(|()| self.questions.flush()).ok()
    }

    fn ask(&mut self, method: &str, params: Value) -> Option<Value> {
        self.last += 1;
        let id = self.last;
        self.say(json!({ "id": id, "method": method, "params": params }))?;
        let until = Instant::now() + TO_ANSWER;
        loop {
            let mut message = self.answers.recv_timeout(until.checked_duration_since(Instant::now())?).ok()?;
            if message["id"] == id && message.get("method").is_none() {
                return message.get_mut("result").map(Value::take);
            }
        }
    }

    /// Says hello, and gives the names of the tools that may know the temperature.
    fn tools(&mut self) -> Option<Vec<String>> {
        let about = json!({ "name": "rustydeck", "version": env!("CARGO_PKG_VERSION") });
        self.ask("initialize", json!({ "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": about }))?;
        self.say(json!({ "method": "notifications/initialized" }))?;
        let list = self.ask("tools/list", json!({}))?;
        let tools = useful(list["tools"].as_array()?);
        log::info!("Argus answers. Worth asking: {tools:?}");
        (!tools.is_empty()).then_some(tools)
    }
}

/// The names of tools that only read, need nothing to work, and sound right.
fn useful(tools: &[Value]) -> Vec<String> {
    const RIGHT: [&str; 9] = ["temperature", "sensor", "overview", "hardware", "cpu", "system", "stats", "status", "summary"];
    const WRONG: [&str; 20] = [
        "kill",
        "end",
        "stop",
        "terminate",
        "close",
        "set",
        "start",
        "launch",
        "run",
        "suspend",
        "resume",
        "delete",
        "remove",
        "enable",
        "disable",
        "change",
        "restart",
        "clean",
        "install",
        "write",
    ];
    let rank = |tool: &Value| {
        let name = tool["name"].as_str()?;
        let lower = name.to_lowercase();
        let mut words = lower.split(|c: char| !c.is_alphanumeric());
        let needs_something = tool["inputSchema"]["required"].as_array().is_some_and(|r| !r.is_empty());
        let (reads, destroys) = (&tool["annotations"]["readOnlyHint"], &tool["annotations"]["destructiveHint"]);
        // Some say nothing about themselves, and then the name has to do
        let safe = *reads == true || (*reads != false && *destroys != true && !words.any(|w| WRONG.contains(&w)));
        (safe && !needs_something && name.len() <= 100).then_some(())?;
        RIGHT.iter().position(|r| lower.contains(r)).map(|rank| (rank, name.to_owned()))
    };
    let mut found: Vec<_> = tools.iter().filter_map(rank).collect();
    found.sort();
    found.into_iter().map(|(_, name)| name).take(MOST_TRIES).collect()
}

fn in_answer(answer: &Value) -> Option<f64> {
    if answer["isError"] == true {
        return None;
    }
    in_json(&answer["structuredContent"]).or_else(|| {
        let texts = answer["content"].as_array()?.iter().filter_map(|c| c["text"].as_str());
        texts.into_iter().find_map(|text| match serde_json::from_str::<Value>(text) {
            Ok(value) if value.is_object() || value.is_array() => in_json(&value),
            _ => in_text(text),
        })
    })
}

/// How sure it is that a number with these words around it is the processor's temperature. `None` if it can't be.
fn sureness(words: &str) -> Option<u8> {
    const NEVER: [&str; 20] = [
        "gpu",
        "graphics",
        "disk",
        "ssd",
        "nvme",
        "drive",
        "battery",
        "memory",
        "dram",
        "max",
        "min",
        "limit",
        "crit",
        "threshold",
        "throttl",
        "fahrenheit",
        "distance",
        "target",
        "peak",
        "board",
    ];
    let has = |any: &[&str]| any.iter().any(|w| words.contains(w));
    let processor = has(&["cpu", "processor", "package", "tctl", "tdie"]);
    let hot = has(&["temp", "celsius", "°c", "degrees", "thermal"]);
    (processor && hot && !has(&NEVER)).then(|| match () {
        () if has(&["package", "tctl", "tdie"]) => 3,
        () if has(&["core", "ccd"]) => 1,
        () => 2,
    })
}

fn in_json(value: &Value) -> Option<f64> {
    let mut best: Option<(u8, f64)> = None;
    search(value, String::new(), 0, &mut best);
    best.map(|(_, degrees)| degrees)
}

/// `path` holds the names on the way here. A thing in a list often says itself what it is: `{"name": "CPU Package", "value": 54}`.
fn search(value: &Value, path: String, depth: u8, best: &mut Option<(u8, f64)>) {
    if depth > 12 {
        return;
    }
    match value {
        Value::Object(parts) => {
            let about = ["name", "label", "sensor", "kind", "type", "unit"].iter().filter_map(|k| parts.get(*k)?.as_str());
            let path = about.filter(|t| t.len() <= 60).fold(path, |path, text| format!("{path} {}", text.to_lowercase()));
            for (name, part) in parts {
                let name = name.to_lowercase();
                if !["index", "id", "count", "age", "timestamp", "samples", "cores", "threads"].contains(&name.as_str()) {
                    search(part, format!("{path} {name}"), depth + 1, best);
                }
            }
        }
        Value::Array(parts) => parts.iter().for_each(|part| search(part, path.clone(), depth + 1, best)),
        Value::Number(number) => {
            let degrees = number.as_f64().filter(|d| is_likely(*d));
            if let (Some(degrees), Some(sure)) = (degrees, sureness(&path))
                && best.is_none_or(|(before, _)| sure > before)
            {
                *best = Some((sure, degrees));
            }
        }
        Value::String(text) => {
            if let (Some(degrees), Some(sure)) = (before_celsius(text), sureness(&path))
                && best.is_none_or(|(before, _)| sure > before)
            {
                *best = Some((sure, degrees));
            }
        }
        _ => {}
    }
}

/// A sentence for a human: `CPU: AMD Ryzen, 12 %, 54 °C`.
fn in_text(text: &str) -> Option<f64> {
    let lines = text.lines().filter_map(|line| {
        let degrees = before_celsius(line)?;
        sureness(&line.to_lowercase()).map(|sure| (sure, degrees))
    });
    lines.fold(None, |best: Option<(u8, f64)>, new| if best.is_none_or(|b| new.0 > b.0) { Some(new) } else { best }).map(|b| b.1)
}

/// The number in front of `°C`.
fn before_celsius(text: &str) -> Option<f64> {
    let before = text[..text.find("°C").or_else(|| text.find("° C"))?].trim_end();
    let start =
        before.rfind(|c: char| !c.is_ascii_digit() && c != '.').map_or(0, |i| i + before[i..].chars().next().map_or(1, char::len_utf8));
    before[start..].parse().ok().filter(|d| is_likely(*d))
}

/// The names in an answer, without any values.
fn names(answer: &Value) -> String {
    fn collect(value: &Value, depth: u8, all: &mut std::collections::BTreeSet<String>) {
        match value {
            Value::Object(parts) if depth < 4 => {
                for (name, part) in parts {
                    if name.len() <= 40 && name.chars().all(|c| c.is_ascii_lowercase() || c == '_' || c.is_ascii_uppercase()) {
                        all.insert(name.clone());
                    }
                    collect(part, depth + 1, all);
                }
            }
            Value::Array(parts) => parts.iter().take(3).for_each(|part| collect(part, depth + 1, all)),
            _ => {}
        }
    }
    let mut all = std::collections::BTreeSet::new();
    collect(&answer["structuredContent"], 0, &mut all);
    for text in answer["content"].as_array().into_iter().flatten().filter_map(|c| c["text"].as_str()) {
        match serde_json::from_str::<Value>(text) {
            Ok(value) => collect(&value, 0, &mut all),
            Err(_) => drop(all.insert("(plain text)".into())),
        }
    }
    all.into_iter().collect::<Vec<_>>().join(" ").chars().take(600).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_temperature_is_found_in_many_shapes() {
        for (answer, degrees) in [
            (
                json!({ "cpu": { "usage": 12.0, "temperature_c": 54.5, "max_temperature_c": 90 }, "gpu": { "temperature_c": 70 } }),
                Some(54.5),
            ),
            (json!({ "cpu_temp": 61, "disk_temp": 40 }), Some(61.0)),
            (json!({ "cpu": { "package": { "temp": 54 }, "cores": [{ "temp": 50 }] } }), Some(54.0)),
            (
                json!({ "sensors": [{ "name": "GPU Core", "kind": "temperature", "value": 70 },
                { "name": "CPU Package", "kind": "temperature", "value": 55, "max": 99 }] }),
                Some(55.0),
            ),
            (json!({ "cpu": { "usage_percent": 54, "temperature": null, "sensors": "disabled" } }), None),
            (json!({ "cpu": { "usage_percent": 54, "clock_mhz": 100 } }), None),
            (json!({ "cpu": { "temperature": "54.5 °C" } }), Some(54.5)),
            (json!({ "gpu": { "temperature_c": 70 } }), None),
            (json!({ "cpu": { "temperature_c": 0 } }), None),
        ] {
            assert_eq!(in_answer(&json!({ "structuredContent": answer })), degrees, "{answer}");
            let text = json!({ "content": [{ "type": "text", "text": answer.to_string() }] });
            assert_eq!(in_answer(&text), degrees, "{answer} as text");
        }
        let said = |text: &str| in_answer(&json!({ "content": [{ "type": "text", "text": text }] }));
        assert_eq!(said("CPU: AMD Ryzen 7, 12 %, 54 °C\nGPU: 70 °C"), Some(54.0));
        assert_eq!(said("GPU: 70 °C\nCPU temperature: sensors are off"), None);
        assert_eq!(said("CPU package 54.5°C"), Some(54.5));
        assert_eq!(in_answer(&json!({ "isError": true, "content": [{ "type": "text", "text": "CPU 54 °C" }] })), None);
    }

    #[test]
    fn only_tools_that_read_are_used() {
        let tools = json!([
            { "name": "set_cpu_affinity" },
            { "name": "end_process", "inputSchema": { "required": ["pid"] } },
            { "name": "get_cpu_details", "inputSchema": { "type": "object", "required": ["core"] } },
            { "name": "system_cleanup", "annotations": { "destructiveHint": true } },
            { "name": "system_overview", "inputSchema": { "type": "object" }, "annotations": { "readOnlyHint": true } },
            { "name": "list_processes" },
            { "name": "hardware_sensors" },
            { "name": "system_restart" },
            { "name": "hardware_reset", "annotations": { "readOnlyHint": false } },
        ]);
        assert_eq!(useful(tools.as_array().unwrap()), ["hardware_sensors", "system_overview"]);
    }

    /// Both ends of a whole conversation, with another program's noise in between.
    #[test]
    fn a_conversation() {
        let (answers, mut say) = std::io::pipe().unwrap();
        let (hear, questions) = std::io::pipe().unwrap();
        let server = std::thread::spawn(move || {
            let mut methods = Vec::new();
            for line in BufReader::new(hear).lines() {
                let asked: Value = serde_json::from_str(&line.unwrap()).unwrap();
                let method = asked["method"].as_str().unwrap().to_owned();
                let result = match method.as_str() {
                    "initialize" => json!({ "protocolVersion": "2025-06-18", "capabilities": { "tools": {} } }),
                    "tools/list" => json!({ "tools": [{ "name": "system_overview" }] }),
                    "tools/call" => json!({ "structuredContent": { "cpu": { "temp_c": 48 } }, "tool": asked["params"]["name"] }),
                    _ => Value::Null,
                };
                methods.push(method);
                if !result.is_null() {
                    writeln!(say, "not JSON\n{}", json!({ "jsonrpc": "2.0", "method": "notifications/message", "params": {} })).unwrap();
                    writeln!(say, "{}", json!({ "jsonrpc": "2.0", "id": asked["id"], "result": result })).unwrap();
                }
            }
            methods
        });
        let mut talk = Conversation::new(answers, questions);
        assert_eq!(talk.tools(), Some(vec!["system_overview".to_string()]));
        let answer = talk.ask("tools/call", json!({ "name": "system_overview", "arguments": {} })).unwrap();
        assert_eq!(in_answer(&answer), Some(48.0));
        assert_eq!(names(&answer), "cpu temp_c");
        drop(talk);
        assert_eq!(server.join().unwrap(), ["initialize", "notifications/initialized", "tools/list", "tools/call"]);
    }

    #[test]
    fn silence_ends() {
        let (answers, say) = std::io::pipe().unwrap();
        drop(say);
        assert_eq!(Conversation::new(answers, std::io::sink()).tools(), None);
    }
}
