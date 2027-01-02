//! Asks Discord on this PC what it allows, for Phase 4b of rustydeck. Writes a report without anything personal.

mod link;
mod report;
mod steps;
#[cfg(test)]
mod tests;

use std::io::{BufRead, Result};
use std::path::PathBuf;
use std::time::Duration;

use serde_json::Value;
use steps::{Place, Test};
use tokio::sync::mpsc::unbounded_channel;

const REPORT: &str = "rustydeck-streaming-test.txt";

struct ThisPc;

#[cfg(windows)]
impl Place for ThisPc {
    type Pipe = tokio::net::windows::named_pipe::NamedPipeClient;

    async fn connect(&self) -> Option<Self::Pipe> {
        (0..10).find_map(|n| tokio::net::windows::named_pipe::ClientOptions::new().open(format!(r"\\?\pipe\discord-ipc-{n}")).ok())
    }

    fn post(&self, path: &str, form: &[(&str, String)]) -> std::result::Result<(u16, Value), String> {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
        let agent = ureq::Agent::config_builder()
            .tls_config(tls)
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(20)))
            .user_agent("rustydeck-discord-test")
            .build()
            .new_agent();
        let form = form.iter().map(|(name, value)| (*name, value.as_str()));
        let mut answer = agent.post(format!("https://discord.com/api/{path}")).send_form(form).map_err(|e| e.to_string())?;
        let text = answer.body_mut().read_to_string().map_err(|e| e.to_string())?;
        Ok((answer.status().as_u16(), serde_json::from_str(&text).unwrap_or_default()))
    }
}

#[cfg(not(windows))]
impl Place for ThisPc {
    type Pipe = tokio::io::DuplexStream;

    async fn connect(&self) -> Option<Self::Pipe> {
        None
    }

    fn post(&self, _path: &str, _form: &[(&str, String)]) -> std::result::Result<(u16, Value), String> {
        Err("only on Windows".into())
    }
}

/// Beside the program, where the owner finds it. Otherwise with the other temporary files.
fn report_file() -> Result<PathBuf> {
    let beside = std::env::current_exe()?.with_file_name(REPORT);
    Ok(if std::fs::write(&beside, "").is_ok() { beside } else { std::env::temp_dir().join(REPORT) })
}

#[tokio::main]
async fn main() {
    let (to, lines) = unbounded_channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if to.send(line).is_err() {
                return;
            }
        }
    });
    let file = report_file().ok();
    let mut test = Test::new(ThisPc, lines, file.clone(), Duration::from_secs(1));
    test.run().await;
    if let Some(file) = file {
        println!("\nThe report is in:\n  {}", file.display());
        #[cfg(windows)]
        let _ = std::process::Command::new("notepad.exe").arg(&file).spawn();
    }
    test.ask("Done. The report opens in Notepad. Press Enter to close this window.").await;
}
