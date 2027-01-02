//! The two things that Discord offers only on the internet: keys, and people's pictures.

use std::time::Duration;

use serde_json::Value;

/// More than enough for a picture of 128 pixels
const LARGEST: u64 = 2 * 1024 * 1024;

/// The tests play Discord on this PC. Nowhere else can be given, so that the keys never go anywhere but to Discord.
fn address(real: &str) -> String {
    let pretend = std::env::var("RUSTYDECK_PRETEND_DISCORD").ok().and_then(|p| p.parse::<u16>().ok());
    pretend.map_or(real.into(), |port| format!("http://127.0.0.1:{port}"))
}

fn agent() -> ureq::Agent {
    let config =
        ureq::Agent::config_builder().http_status_as_error(false).timeout_global(Some(Duration::from_secs(15))).user_agent("rustydeck");
    // Checks certificates as Windows does
    #[cfg(windows)]
    let config = {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        config.tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build())
    };
    config.build().new_agent()
}

/// The number of the answer and what is in it, or nothing without internet.
pub fn post(path: &str, form: &[(&str, &str)]) -> Option<(u16, Value)> {
    let sent = agent().post(format!("{}/{path}", address("https://discord.com/api"))).send_form(form.iter().copied());
    let mut answer = sent.inspect_err(|e| log::warn!("discord.com: {e}")).ok()?;
    let text = answer.body_mut().read_to_string().ok()?;
    Some((answer.status().as_u16(), serde_json::from_str(&text).unwrap_or_default()))
}

/// `face` comes from `Person`, which has checked it.
pub fn face(face: &str) -> Option<Vec<u8>> {
    let url = format!("{}/avatars/{face}.png?size=128", address("https://cdn.discordapp.com"));
    let mut answer = agent().get(url).call().ok().filter(|a| a.status() == 200)?;
    let bytes = answer.body_mut().with_config().limit(LARGEST).read_to_vec().ok()?;
    bytes.starts_with(b"\x89PNG").then_some(bytes)
}
