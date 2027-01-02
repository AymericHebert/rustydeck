//! What plays on the PC: any program that tells Windows about its music, such as Spotify or a browser.
//! Nothing about it is saved or logged, and it never leaves the home network.

use std::collections::VecDeque;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::pictures::{self, PictureId};
use crate::platform::Player;
use crate::state::App;
use crate::stats::PATIENCE;

const EVERY: Duration = Duration::from_millis(500);
/// A program often gives the new title first, and the new cover a moment later.
const COVER_COMES_WITHIN: Duration = Duration::from_secs(5);
/// A song that is this far from where it should be has been moved. The pages count the seconds themselves.
const MOVED: f64 = 1.5;
const LONGEST_TEXT: usize = 300;
/// The last two: the iPad may still be asking for the one before.
const MOST_COVERS: usize = 2;

/// The only things that an iPad can ask of the music. They are fixed, as with the volume.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(tag = "what", rename_all = "lowercase")]
pub enum Command {
    Play,
    Pause,
    Next,
    Previous,
    /// In seconds from the start of the song
    Seek {
        to: f64,
    },
}

/// What the program allows at the moment.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub struct Can {
    pub toggle: bool,
    pub next: bool,
    pub previous: bool,
    pub seek: bool,
}

/// What Windows says at one moment.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Song {
    pub title: String,
    pub artist: String,
    pub playing: bool,
    /// In seconds. Missing for a live stream, and for programs that don't say.
    pub length: Option<f64>,
    pub position: f64,
    /// 1 is the normal speed
    pub rate: f64,
    pub can: Can,
    /// Spotify draws a frame and its name around the covers that it gives to Windows
    pub framed: bool,
}

impl Song {
    fn is_same_song(&self, other: &Song) -> bool {
        self.title == other.title && self.artist == other.artist && self.length == other.length
    }

    /// Where the song is after this much time.
    fn position_after(&self, time: Duration) -> f64 {
        let position = if self.playing { self.position + time.as_secs_f64() * self.rate } else { self.position };
        position.clamp(0.0, self.length.unwrap_or(f64::MAX))
    }

    /// Whether a page that heard of `before`, this long ago, has to hear of this one.
    fn is_news(&self, before: &Song, time: Duration) -> bool {
        let expected = before.position_after(time);
        let moved = self.length.is_some() && (self.position - expected).abs() > MOVED;
        moved || Song { position: 0.0, ..self.clone() } != Song { position: 0.0, ..before.clone() }
    }
}

/// Titles can hold anything, such as a whole web page.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn short(text: &str) -> String {
    text.trim().chars().filter(|c| !c.is_control()).take(LONGEST_TEXT).collect()
}

/// Which program to show, of `(name, plays)`. What plays wins, then what was shown before, so that a paused song stays.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn choose(all: &[(String, bool)], current: Option<&str>, shown: Option<&str>) -> Option<usize> {
    let find = |name: Option<&str>, plays: bool| all.iter().position(|(n, p)| Some(n.as_str()) == name && (*p || !plays));
    let any = || all.iter().position(|(_, plays)| *plays);
    find(current, true).or_else(any).or_else(|| find(shown, false)).or_else(|| find(current, false)).or((!all.is_empty()).then_some(0))
}

/// What the pages are told.
#[derive(Serialize)]
pub struct Shown {
    #[serde(flatten)]
    song: Song,
    cover: Option<PictureId>,
}

#[derive(Default)]
pub struct Media {
    /// Goes up with every change that the pages can't know by themselves. 0 while nobody has looked.
    number: u64,
    now: Option<(Song, Instant)>,
    cover: Option<PictureId>,
    covers: VecDeque<(PictureId, Arc<[u8]>)>,
    known: bool,
}

impl Media {
    /// What is new since this number. The inner `None` says that nothing plays.
    pub fn newer_than(&self, seen: u64) -> Option<(u64, Option<Shown>)> {
        if !self.known || self.number == seen {
            return None;
        }
        let shown = self.now.as_ref().map(|(song, at)| {
            let song = Song { position: song.position_after(at.elapsed()), ..song.clone() };
            Shown { song, cover: self.cover.clone() }
        });
        Some((self.number, shown))
    }

    pub fn cover(&self, id: &PictureId) -> Option<Arc<[u8]>> {
        self.covers.iter().find(|(known, _)| known == id).map(|(_, bytes)| bytes.clone())
    }

    /// Says whether this is news for the pages.
    fn song(&mut self, song: Option<Song>) -> bool {
        let news = match (&self.now, &song) {
            (None, None) => !self.known,
            (Some((before, at)), Some(song)) => song.is_news(before, at.elapsed()),
            _ => true,
        };
        if news || !self.known {
            self.now = song.map(|s| (s, Instant::now()));
            self.known = true;
            self.number += 1;
        }
        news
    }

    fn set_cover(&mut self, bytes: Option<Vec<u8>>) -> bool {
        let bytes = bytes.filter(|b| b.len() <= pictures::LARGEST && pictures::kind(b).is_some());
        let id = bytes.as_deref().map(PictureId::of);
        if id == self.cover {
            return false;
        }
        if let (Some(id), Some(bytes)) = (&id, bytes)
            && self.cover(id).is_none()
        {
            self.covers.push_back((id.clone(), bytes.into()));
            if self.covers.len() > MOST_COVERS {
                self.covers.pop_front();
            }
        }
        self.cover = id;
        self.number += 1;
        true
    }

    fn forget(&mut self) {
        let number = self.number;
        *self = Media { number, ..Media::default() };
    }
}

pub fn watch(app: &Arc<App>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut player: Option<Player> = None;
        let mut last: Option<Song> = None;
        let mut changed = Instant::now();
        loop {
            let idle = |w: &crate::watching::Watching| !w.media();
            if idle(&app.watching) {
                app.media.lock().unwrap().forget();
                last = None;
                app.watching.wait_while(idle, PATIENCE, || player = None);
            }
            let player = player.get_or_insert_with(Player::new);
            let song = player.song();
            let same = matches!((&last, &song), (Some(a), Some(b)) if a.is_same_song(b)) || (last.is_none() && song.is_none());
            if !same {
                changed = Instant::now();
            }
            // Read before the title is sent, so that most songs arrive whole
            let cover = (changed.elapsed() < COVER_COMES_WITHIN).then(|| player.cover());
            last.clone_from(&song);
            let news = {
                let mut media = app.media.lock().unwrap();
                let cover_is_new = cover.is_some_and(|c| media.set_cover(c));
                media.song(song) | cover_is_new
            };
            if news {
                app.tell_everyone();
            }
            app.watching.wait(EVERY);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song() -> Song {
        let can = Can { toggle: true, next: true, previous: true, seek: true };
        Song { title: "A".into(), artist: "B".into(), playing: true, length: Some(200.0), position: 10.0, rate: 1.0, can, framed: false }
    }

    #[test]
    fn the_pages_hear_only_what_they_cannot_know() {
        let after = |position: f64| Song { position, ..song() };
        let time = Duration::from_secs(5);
        assert!(!after(15.2).is_news(&song(), time));
        assert!(after(10.0).is_news(&song(), time), "it stands still");
        assert!(after(60.0).is_news(&song(), time));
        assert!(Song { playing: false, ..after(15.0) }.is_news(&song(), time));
        let stream = Song { length: None, position: 0.0, ..song() };
        assert!(!stream.is_news(&stream, time), "a program that gives no times");
        assert_eq!(song().position_after(Duration::from_secs(900)), 200.0);
        assert_eq!(Song { playing: false, ..song() }.position_after(time), 10.0);
    }

    #[test]
    fn what_plays_is_shown_and_a_paused_song_stays() {
        let all = |plays: [bool; 3]| ["zen", "spotify", "vlc"].map(String::from).into_iter().zip(plays).collect::<Vec<_>>();
        assert_eq!(choose(&all([false, true, true]), Some("vlc"), Some("spotify")), Some(2));
        assert_eq!(choose(&all([false, true, false]), Some("zen"), None), Some(1));
        assert_eq!(choose(&all([false; 3]), Some("zen"), Some("spotify")), Some(1));
        assert_eq!(choose(&all([false; 3]), Some("zen"), Some("closed")), Some(0));
        assert_eq!(choose(&all([false; 3]), None, None), Some(0));
        assert_eq!(choose(&[], Some("zen"), None), None);
    }

    #[test]
    fn only_the_last_covers_are_kept() {
        let png = |n: u8| [&b"\x89PNG\r\n\x1a\n"[..], &[n; 20]].concat();
        let mut media = Media::default();
        assert!(media.newer_than(0).is_none(), "nobody has looked yet");
        for n in 0..4 {
            assert!(media.set_cover(Some(png(n))));
            assert!(!media.set_cover(Some(png(n))));
        }
        assert!(media.song(Some(song())));
        let (number, shown) = media.newer_than(0).unwrap();
        let sent = serde_json::to_value(shown).unwrap();
        assert_eq!((&sent["title"], &sent["can"]["seek"]), (&"A".into(), &true.into()));
        assert!(media.newer_than(number).is_none());
        assert_eq!(media.covers.len(), MOST_COVERS);
        assert!(media.cover(&PictureId::of(&png(3))).is_some() && media.cover(&PictureId::of(&png(0))).is_none());
        assert!(media.set_cover(Some(b"<svg onload=...>".to_vec())), "the old cover goes");
        assert_eq!(media.cover, None);
        media.forget();
        assert!(media.covers.is_empty() && media.newer_than(0).is_none());
        assert!(media.song(None), "the pages hear that nothing plays");
    }

    #[test]
    fn only_these_commands_exist() {
        let read = |text: &str| serde_json::from_str::<Command>(text);
        assert_eq!(read(r#"{"what":"seek","to":12.5}"#).unwrap(), Command::Seek { to: 12.5 });
        assert_eq!(read(r#"{"what":"next"}"#).unwrap(), Command::Next);
        assert!(read(r#"{"what":"open"}"#).is_err());
    }
}
