//! The WebRTC test for Phase 6: plays a short, ready-made H.264 clip in a loop.
//! No screen is captured here. It only answers whether the iPad accepts video from this PC.

use std::io::ErrorKind;
use std::net::{IpAddr, UdpSocket};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

use str0m::change::SdpOffer;
use str0m::format::Codec;
use str0m::media::{MediaKind, MediaTime, Mid};
use str0m::net::{Protocol, Receive};
use str0m::{Candidate, Event, IceConnectionState, Input, Output, Rtc, RtcConfig};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

const FRAMES_PER_SECOND: u64 = 30;
/// Nobody is paired yet, so keep what a stranger on the network could ask for small.
const MOST_AT_ONCE: usize = 2;
const LONGEST: Duration = Duration::from_secs(90);

static RUNNING: AtomicUsize = AtomicUsize::new(0);
static CLIP: LazyLock<Vec<&[u8]>> = LazyLock::new(|| frames(include_bytes!("../assets/test/clip-720p30.h264")));

struct Running;

impl Running {
    fn start() -> Option<Running> {
        let claim = |n| (n < MOST_AT_ONCE).then_some(n + 1);
        RUNNING.try_update(Ordering::SeqCst, Ordering::SeqCst, claim).is_ok().then_some(Running)
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        RUNNING.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Takes the browser's offer and returns the answer. The video runs on its own thread until the browser leaves.
pub fn answer(offer: &str, address: IpAddr) -> Result<String> {
    let running = Running::start().ok_or("two video tests are already running")?;
    let offer = SdpOffer::from_sdp_string(&without_candidates(offer))?;

    let crypto = Arc::new(str0m::crypto::from_feature_flags());
    let mut rtc = RtcConfig::new().set_crypto_provider(crypto).clear_codecs().enable_h264(true).build(Instant::now());
    let socket = UdpSocket::bind((address, 0))?;
    rtc.add_local_candidate(Candidate::host(socket.local_addr()?, "udp")?);
    let answer = rtc.sdp_api().accept_offer(offer)?.to_sdp_string();

    std::thread::Builder::new().name("video test".into()).spawn(move || {
        let _running = running;
        if let Err(e) = play(rtc, &socket) {
            log::warn!("video test: {e}");
        }
    })?;
    Ok(answer)
}

/// Browsers hide their address behind a random `.local` name. We don't need it: the browser contacts us first.
fn without_candidates(sdp: &str) -> String {
    sdp.lines()
        .filter(|l| !l.starts_with("a=candidate:") && !l.starts_with("a=end-of-candidates"))
        .flat_map(|l| [l.trim_end(), "\r\n"])
        .collect()
}

fn play(mut rtc: Rtc, socket: &UdpSocket) -> Result<()> {
    let own = socket.local_addr()?;
    let stop = Instant::now() + LONGEST;
    let step = Duration::from_micros(1_000_000 / FRAMES_PER_SECOND);
    let mut buffer = vec![0; 2000];
    let mut video: Option<Mid> = None;
    let mut next = None;
    let mut frame: u64 = 0;

    while rtc.is_alive() && Instant::now() < stop {
        let wake = match rtc.poll_output()? {
            Output::Timeout(at) => at,
            Output::Transmit(packet) => {
                // The network may be gone for a moment. WebRTC copes with lost packets.
                if let Err(e) = socket.send_to(&packet.contents, packet.destination) {
                    log::debug!("video test: {e}");
                }
                continue;
            }
            Output::Event(event) => {
                match event {
                    Event::Connected => next = Some(Instant::now()),
                    Event::MediaAdded(media) if media.kind == MediaKind::Video => video = Some(media.mid),
                    Event::IceConnectionStateChange(IceConnectionState::Disconnected) => break,
                    _ => {}
                }
                continue;
            }
        };

        let now = Instant::now();
        if let (Some(mid), Some(due)) = (video, next)
            && now >= due
        {
            send(&mut rtc, mid, frame, now)?;
            frame += 1;
            next = Some(due + step);
            continue;
        }

        let wake = next.map_or(wake, |due| due.min(wake));
        let wait = wake.saturating_duration_since(now);
        if wait.is_zero() {
            rtc.handle_input(Input::Timeout(now))?;
            continue;
        }
        socket.set_read_timeout(Some(wait))?;
        match socket.recv_from(&mut buffer) {
            Ok((n, source)) => {
                // Anything that is not WebRTC is ignored
                if let Ok(contents) = buffer[..n].try_into() {
                    rtc.handle_input(Input::Receive(Instant::now(), Receive { proto: Protocol::Udp, source, destination: own, contents }))?;
                }
            }
            // ConnectionReset: Windows reports that an earlier packet was not delivered
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::ConnectionReset) => {
                rtc.handle_input(Input::Timeout(Instant::now()))?;
            }
            Err(e) => return Err(e.into()),
        }
    }
    Ok(())
}

fn send(rtc: &mut Rtc, mid: Mid, frame: u64, now: Instant) -> Result<()> {
    let Some(writer) = rtc.writer(mid) else { return Ok(()) };
    let h264 = |p: &&str0m::format::PayloadParams| p.spec().codec == Codec::H264;
    // Mode 1 is the one that can split a frame over several packets
    let pt = writer
        .payload_params()
        .filter(h264)
        .max_by_key(|p| p.spec().format.packetization_mode == Some(1))
        .ok_or("the browser has no H.264")?
        .pt();
    let picture = CLIP[frame as usize % CLIP.len()];
    writer.write(pt, now, MediaTime::from_90khz(frame * 90_000 / FRAMES_PER_SECOND), picture)?;
    Ok(())
}

/// Splits the clip at its access unit delimiters, so that each part is one picture.
fn frames(clip: &[u8]) -> Vec<&[u8]> {
    const DELIMITER: [u8; 5] = [0, 0, 0, 1, 9];
    let mut starts: Vec<usize> = clip.windows(5).enumerate().filter(|(_, w)| *w == DELIMITER).map(|(i, _)| i).collect();
    starts.push(clip.len());
    starts.windows(2).map(|w| &clip[w[0]..w[1]]).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clip_is_four_seconds_and_starts_with_a_whole_picture() {
        assert_eq!(CLIP.len() as u64, 4 * FRAMES_PER_SECOND);
        // 7 is the description every decoder needs first
        assert!(CLIP[0].windows(5).any(|w| w[..4] == [0, 0, 0, 1] && w[4] & 0x1f == 7));
    }

    #[test]
    fn hidden_addresses_are_left_out() {
        let sdp = "v=0\r\na=candidate:1 1 udp 1 abc.local 5 typ host\r\na=end-of-candidates\r\na=mid:0\r\n";
        assert_eq!(without_candidates(sdp), "v=0\r\na=mid:0\r\n");
    }

    #[test]
    fn nonsense_is_refused() {
        assert!(answer("hello", [127, 0, 0, 1].into()).is_err());
        assert_eq!(RUNNING.load(Ordering::SeqCst), 0);
    }
}
