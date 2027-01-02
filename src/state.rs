//! Everything the web server shares between its connections.

use std::collections::HashSet;
use std::sync::Mutex;

use tokio::sync::{Semaphore, watch};

use crate::actions::Volume;
use crate::cert::Certificate;
use crate::deck::DeckStore;
use crate::discord::Discord;
use crate::front::Front;
use crate::media::Media;
use crate::mixer::Mixer;
use crate::pairing::Devices;
use crate::pictures::Pictures;
use crate::stats::Stats;
use crate::temperature::Temperature;
use crate::watching::Watching;
use crate::{net, platform};

/// Few at a time may wait to be let in, so that strangers can't take the places of paired iPads.
const MOST_WAITING: usize = 8;
const MOST_CONNECTIONS: usize = 24;

pub struct App {
    /// `gaming-pc.local`
    pub name: Option<String>,
    /// The port of plain `http`, for the PC page and for installing the certificate
    pub port: u16,
    /// What iPads use. Missing if the certificate could not be made or the port is taken.
    pub secure: Option<Secure>,
    pub devices: Devices,
    pub deck: DeckStore,
    pub pictures: Pictures,
    pub discord: Discord,
    pub mixer: Mixer,
    /// The IDs of the installed programs, since the editor last asked for them
    pub programs: Mutex<HashSet<String>>,
    pub volume: Mutex<Option<Volume>>,
    /// Who looks at what: nothing is measured for nobody
    pub watching: Watching,
    pub stats: Mutex<Stats>,
    pub temperature: Temperature,
    pub media: Mutex<Media>,
    pub front: Mutex<Front>,
    /// What went wrong at the start, in words for the owner
    pub problems: Vec<String>,
    /// Tells every connection to look for news
    pub changed: watch::Sender<()>,
    pub waiting: Semaphore,
    pub connections: Semaphore,
}

pub struct Secure {
    pub port: u16,
    pub certificate: Certificate,
}

/// What comes from the settings folder.
pub struct Kept {
    pub devices: Devices,
    pub deck: DeckStore,
    pub pictures: Pictures,
    pub discord: Discord,
    pub mixer: Mixer,
}

impl App {
    pub fn new(port: u16, secure: Option<Secure>, kept: Kept, problems: Vec<String>) -> App {
        let Kept { devices, deck, pictures, discord, mixer } = kept;
        App {
            name: net::local_name(),
            port,
            secure,
            devices,
            deck,
            pictures,
            discord,
            mixer,
            programs: Mutex::default(),
            volume: Mutex::new(None),
            watching: Watching::default(),
            stats: Mutex::default(),
            temperature: Temperature::default(),
            media: Mutex::default(),
            front: Mutex::default(),
            problems,
            changed: watch::Sender::new(()),
            waiting: Semaphore::new(MOST_WAITING),
            connections: Semaphore::new(MOST_CONNECTIONS),
        }
    }

    /// Call after anything that an iPad shows has changed.
    pub fn tell_everyone(&self) {
        self.changed.send_replace(());
    }

    /// Looks at the PC's volume, which other programs and the keyboard change too.
    pub fn look_at_volume(&self) {
        let now = platform::volume();
        let before = std::mem::replace(&mut *self.volume.lock().unwrap(), now);
        if now != before {
            self.tell_everyone();
        }
    }
}
