//! LibreHardwareMonitor, with “Remote Web Server” switched on in its options. It answers with a page of numbers on the PC itself.

use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream};
use std::time::Duration;

use serde_json::Value;

use super::is_likely;
use crate::net;

const PORT: u16 = 8085;
const TO_CONNECT: Duration = Duration::from_millis(400);
const TO_ANSWER: Duration = Duration::from_secs(3);
const LONGEST_ANSWER: u64 = 4 * 1024 * 1024;
const BEFORE_THE_BODY: &[u8] = b"\r\n\r\n";

/// The address where it answers.
pub struct Monitor(IpAddr);

impl Monitor {
    /// It may listen on only one of the PC's own addresses.
    pub fn find() -> Option<(Monitor, f64)> {
        let own = net::interfaces().into_iter().map(|i| i.ip()).filter(|ip| ip.is_ipv4() && !ip.is_loopback());
        std::iter::once(IpAddr::from(Ipv4Addr::LOCALHOST)).chain(own).find_map(|ip| {
            let mut found = Monitor(ip);
            found.degrees().map(|degrees| (found, degrees))
        })
    }

    pub fn degrees(&mut self) -> Option<f64> {
        let answer = ask(SocketAddr::new(self.0, PORT)).ok()?;
        find(&serde_json::from_slice(body(&answer)?).ok()?)
    }
}

fn ask(address: SocketAddr) -> std::io::Result<Vec<u8>> {
    let mut stream = TcpStream::connect_timeout(&address, TO_CONNECT)?;
    stream.set_read_timeout(Some(TO_ANSWER))?;
    stream.set_write_timeout(Some(TO_ANSWER))?;
    // 1.0, so that the answer comes in one piece and then the connection ends
    write!(stream, "GET /data.json HTTP/1.0\r\nHost: {address}\r\nConnection: close\r\n\r\n")?;
    let mut answer = Vec::new();
    stream.take(LONGEST_ANSWER).read_to_end(&mut answer)?;
    Ok(answer)
}

fn body(answer: &[u8]) -> Option<&[u8]> {
    let good = answer.starts_with(b"HTTP/1.") && answer.get(8..13) == Some(b" 200 ");
    let start = answer.windows(BEFORE_THE_BODY.len()).position(|w| w == BEFORE_THE_BODY)?;
    good.then(|| &answer[start + BEFORE_THE_BODY.len()..])
}

/// The best names first: the whole chip, and then what comes close.
const NAMES: [&str; 7] = ["CPU Package", "Core (Tctl/Tdie)", "Core (Tdie)", "Core (Tctl)", "CPU Cores", "Core Average", "Core Max"];

/// The answer is a tree: the PC, its parts, the kinds of numbers, and the numbers.
fn find(tree: &Value) -> Option<f64> {
    let mut found = Vec::new();
    collect(tree, 0, &mut found);
    let best = |(name, _): &(&str, f64)| NAMES.iter().position(|n| n == name).unwrap_or(NAMES.len());
    found.into_iter().min_by_key(best).map(|(_, degrees)| degrees)
}

fn collect<'a>(node: &'a Value, depth: u8, found: &mut Vec<(&'a str, f64)>) {
    let text = |key: &str| node[key].as_str().unwrap_or_default();
    let of_the_processor = text("SensorId").starts_with("/amdcpu/") || text("SensorId").starts_with("/intelcpu/");
    if of_the_processor && text("Type") == "Temperature" && !text("Text").contains("TjMax") {
        let degrees = node["RawValue"].as_f64().or_else(|| celsius(text("RawValue"))).or_else(|| celsius(text("Value")));
        if let Some(degrees) = degrees.filter(|d| is_likely(*d)) {
            found.push((text("Text"), degrees));
        }
    }
    if depth < 20 {
        node["Children"].as_array().into_iter().flatten().for_each(|child| collect(child, depth + 1, found));
    }
}

/// `54,3 °C` or `54.3`. Another unit than Celsius doesn't count.
fn celsius(text: &str) -> Option<f64> {
    let number = text.trim().trim_end_matches("°C").trim();
    number.replace(',', ".").parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sensor(id: &str, text: &str, value: &str) -> Value {
        json!({ "id": 9, "Text": text, "Children": [], "Min": "", "Value": value, "Max": "", "SensorId": id, "Type": "Temperature" })
    }

    fn pc(sensors: Vec<Value>) -> Value {
        let part = json!({ "Text": "AMD Ryzen", "Children": [{ "Text": "Temperatures", "Children": sensors }] });
        json!({ "id": 0, "Text": "Sensor", "Children": [{ "Text": "GAMING-PC", "Children": [part] }] })
    }

    #[test]
    fn the_whole_chip_wins_from_its_parts() {
        let amd = pc(vec![
            sensor("/gpu-nvidia/0/temperature/0", "GPU Core", "70,0 °C"),
            sensor("/amdcpu/0/temperature/3", "CCD1 (Tdie)", "48,5 °C"),
            sensor("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "54,3 °C"),
        ]);
        assert_eq!(find(&amd), Some(54.3));
        let intel = pc(vec![
            sensor("/intelcpu/0/temperature/9", "CPU Core #1 Distance to TjMax", "50.0 °C"),
            sensor("/intelcpu/0/temperature/1", "CPU Core #1", "41.0 °C"),
            sensor("/intelcpu/0/temperature/0", "CPU Package", "45.0 °C"),
        ]);
        assert_eq!(find(&intel), Some(45.0));
        let mut raw = sensor("/intelcpu/0/temperature/0", "CPU Package", "113.0 °F");
        assert_eq!(find(&pc(vec![raw.clone()])), None, "not in Celsius");
        raw["RawValue"] = 45.25.into();
        assert_eq!(find(&pc(vec![raw])), Some(45.25));
    }

    #[test]
    fn nothing_useful_is_nothing() {
        assert_eq!(find(&pc(vec![sensor("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "0,0 °C")])), None, "it runs without its driver");
        assert_eq!(find(&json!([1, "x", null])), None);
        assert_eq!(body(b"HTTP/1.1 401 Unauthorized\r\n\r\n{}"), None);
        assert_eq!(body(b"HTTP/1.1 200 OK\r\nX: y\r\n\r\n{}"), Some(&b"{}"[..]));
        assert_eq!(body(b"SSH-2.0"), None);
    }
}
