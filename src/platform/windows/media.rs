//! The music that Windows shows above its volume: every program that tells it what plays.

use std::sync::Mutex;
use std::time::Duration;

use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
use windows::Win32::System::SystemInformation::GetSystemTimeAsFileTime;
use windows::core::Result;

use crate::actions::{Done, Failure, failed};
use crate::media::{Can, Command, Song, choose, short};
use crate::pictures::LARGEST;

/// Windows counts time in steps of 100 nanoseconds.
const TICKS: f64 = 1e7;
/// A program that reports a position from longer ago than this has stopped telling.
const OLD: f64 = 24.0 * 3600.0;

/// The program that the iPad shows, so that its buttons reach the same one.
static SHOWN: Mutex<Option<String>> = Mutex::new(None);

fn manager() -> Result<Manager> {
    // Already started on this thread is fine too
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    Manager::RequestAsync()?.join()
}

fn name(session: &Session) -> String {
    session.SourceAppUserModelId().map(|n| n.to_string_lossy()).unwrap_or_default()
}

fn plays(session: &Session) -> bool {
    session.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|s| s == Status::Playing)
}

fn find(manager: &Manager) -> Option<Session> {
    let all: Vec<Session> = manager.GetSessions().ok()?.into_iter().collect();
    let known: Vec<(String, bool)> = all.iter().map(|s| (name(s), plays(s))).collect();
    let current = manager.GetCurrentSession().ok().map(|s| name(&s));
    let mut shown = SHOWN.lock().unwrap();
    let chosen = choose(&known, current.as_deref(), shown.as_deref())?;
    *shown = Some(known[chosen].0.clone());
    all.into_iter().nth(chosen)
}

/// Reads what plays. It stays open while somebody looks.
pub struct Player {
    manager: Option<Manager>,
    session: Option<Session>,
}

impl Player {
    pub fn new() -> Player {
        let manager = manager().map_err(|e| log::warn!("what plays can't be read: {e}")).ok();
        Player { manager, session: None }
    }

    /// `None` if nothing plays.
    pub fn song(&mut self) -> Option<Song> {
        self.session = find(self.manager.as_ref()?);
        let song = read(self.session.as_ref()?).ok()?;
        // Some programs stay in the list after their music has ended
        (!song.title.is_empty() || !song.artist.is_empty()).then_some(song)
    }

    pub fn cover(&mut self) -> Option<Vec<u8>> {
        cover(self.session.as_ref()?).ok()
    }
}

fn read(session: &Session) -> Result<Song> {
    let about = session.TryGetMediaPropertiesAsync()?.join()?;
    let info = session.GetPlaybackInfo()?;
    let controls = info.Controls()?;
    let playing = info.PlaybackStatus()? == Status::Playing;
    let rate = info.PlaybackRate().and_then(|r| r.Value()).ok().filter(|r| r.is_finite() && *r > 0.0).unwrap_or(1.0);
    let times = session.GetTimelineProperties()?;
    let seconds = |ticks: i64| ticks as f64 / TICKS;
    let start = seconds(times.StartTime()?.duration);
    let length = Some(seconds(times.EndTime()?.duration) - start).filter(|l| *l >= 1.0);
    // The position is from when the program last told it
    let since = if playing { since(times.LastUpdatedTime()?.universal_time) * rate } else { 0.0 };
    let position = (seconds(times.Position()?.duration) - start + since).clamp(0.0, length.unwrap_or(0.0));
    Ok(Song {
        title: short(&about.Title()?.to_string_lossy()),
        artist: short(&about.Artist()?.to_string_lossy()),
        playing,
        length,
        position,
        rate,
        can: Can {
            toggle: if playing { controls.IsPauseEnabled()? } else { controls.IsPlayEnabled()? },
            next: controls.IsNextEnabled()?,
            previous: controls.IsPreviousEnabled()?,
            seek: length.is_some() && controls.IsPlaybackPositionEnabled()?,
        },
        framed: name(session).to_lowercase().contains("spotify"),
    })
}

/// Seconds since a moment of Windows' clock. 0 for one that makes no sense, such as “never”.
fn since(moment: i64) -> f64 {
    let now = unsafe { GetSystemTimeAsFileTime() };
    let now = i64::from(now.dwHighDateTime) << 32 | i64::from(now.dwLowDateTime);
    let passed = now.saturating_sub(moment) as f64 / TICKS;
    if (0.0..OLD).contains(&passed) { passed } else { 0.0 }
}

fn cover(session: &Session) -> Result<Vec<u8>> {
    let stream = session.TryGetMediaPropertiesAsync()?.join()?.Thumbnail()?.OpenReadAsync()?.join()?;
    let size = stream.Size()?.min(LARGEST as u64 + 1) as u32;
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    let size = reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0; size as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

pub fn play(command: Command) -> Done {
    let nothing = || Failure { reason: "Nothing is playing".into(), more: None };
    let session = manager().ok().and_then(|m| find(&m)).ok_or_else(nothing)?;
    let ask = || match command {
        Command::Play => session.TryPlayAsync()?.join(),
        Command::Pause => session.TryPauseAsync()?.join(),
        Command::Next => session.TrySkipNextAsync()?.join(),
        Command::Previous => session.TrySkipPreviousAsync()?.join(),
        Command::Seek { to } => {
            let times = session.GetTimelineProperties()?;
            let (start, end) = (times.StartTime()?.duration, times.EndTime()?.duration);
            let to = start.saturating_add((to * TICKS) as i64).clamp(start, end.max(start));
            session.TryChangePlaybackPositionAsync(to)?.join()
        }
    };
    match ask() {
        Ok(true) => {
            // The program needs a moment before it tells the new state
            std::thread::sleep(Duration::from_millis(150));
            Ok(())
        }
        Ok(false) => failed("The program refused it"),
        Err(e) => {
            log::info!("music: {e}");
            failed("The program didn't answer")
        }
    }
}
