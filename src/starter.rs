//! The pages of a new deck. They use only what every Windows 11 PC has, and three apps if they are installed.

use std::collections::BTreeMap;

use crate::actions::{Action, System};
use crate::deck::{Background, Deck, Gesture, Kind, Layout, Page, Saved, Size, Spot, Tile, Tone};
use crate::platform;

/// One page as a drawing: every pair of letters is a tile, and a tile covers all the places with its letters.
type Drawing = [&'static str];

pub fn deck() -> Deck {
    build(platform::handles)
}

/// `installed` says whether an app that handles addresses such as `steam:` is there.
fn build(installed: impl Fn(&str) -> bool) -> Deck {
    let mut make = Maker::default();
    let mut start = vec![
        tile("ck", Kind::Clock, "Clock", "clock", Tone::Plain),
        make.button("dl", "Downloads", "folder", Tone::Plain, open("shell:Downloads"), "Open Downloads"),
        make.button("yt", "YouTube", "youtube-logo", Tone::Coral, open("https://www.youtube.com"), "Open YouTube"),
        make.button("no", "Notepad", "notepad", Tone::Blue, switch("notepad.exe"), "Go to Notepad"),
        make.button("nn", "New note", "note-pencil", Tone::Blue, new_note(), "Write a new note"),
        make.button("ca", "Calculator", "calculator", Tone::Plain, open("calc.exe"), "Open Calculator"),
        make.button("te", "Terminal", "terminal-window", Tone::Plain, open("wt.exe"), "Open Terminal"),
        make.button("tm", "Task Manager", "pulse", Tone::Green, open("taskmgr.exe"), "Open Task Manager"),
        make.button("se", "Settings", "gear", Tone::Plain, open("ms-settings:"), "Open Settings"),
        make.button("sc", "Screenshot", "camera", Tone::Plain, system(System::Screenshot), "Take a screenshot"),
        make.button("de", "Desktop", "desktop", Tone::Plain, system(System::ShowDesktop), "Show the desktop"),
        make.button("mu", "Music", "play-pause", Tone::Violet, keys("PlayPause"), "Play or pause"),
        make.button("lo", "Lock PC", "lock", Tone::Plain, system(System::Lock), "Lock the PC"),
    ];
    make.more(&mut start, "dl", Gesture::Up, "documents", open("shell:Personal"), "Open Documents");
    make.more(&mut start, "dl", Gesture::Down, "pictures", open("shell:My Pictures"), "Open Pictures");
    make.more(&mut start, "sc", Gesture::Hold, "snip", keys("Win+Shift+S"), "Screenshot of a part");
    make.more(&mut start, "mu", Gesture::Up, "next", keys("NextTrack"), "Next song");
    make.more(&mut start, "mu", Gesture::Down, "previous", keys("PreviousTrack"), "Previous song");

    let mut volume = tile("vo", Kind::Slider, "Volume", "speaker-high", Tone::Teal);
    volume.does.insert(Gesture::Tap, make.action("mute", "Mute or unmute", system(System::Mute)));
    start.push(volume);

    let mut power = tile("pw", Kind::Folder, "Power", "power", Tone::Pink);
    power.inside = vec![
        make.button("sl", "Sleep", "moon", Tone::Violet, system(System::Sleep), "Put the PC to sleep"),
        make.button("re", "Restart", "arrow-clockwise", Tone::Coral, system(System::Restart), "Restart the PC"),
        make.button("sd", "Shut down", "power", Tone::Pink, system(System::ShutDown), "Shut down the PC"),
    ];
    start.push(power);

    for (id, scheme, label, icon, tone, target) in [
        ("di", "discord", "Discord", "discord-logo", Tone::Blue, "discord:"),
        ("st", "steam", "Steam", "steam-logo", Tone::Plain, "steam://open/main"),
        ("sp", "spotify", "Spotify", "spotify-logo", Tone::Green, "spotify:"),
    ] {
        if installed(scheme) {
            start.push(make.button(id, label, icon, tone, open(target), &format!("Open {label}")));
        }
    }

    let mut edit = Vec::new();
    for (id, label, icon, tone, shortcut) in [
        ("co", "Copy", "copy", Tone::Coral, "Ctrl+C"),
        ("pa", "Paste", "clipboard", Tone::Coral, "Ctrl+V"),
        ("cu", "Cut", "scissors", Tone::Plain, "Ctrl+X"),
        ("un", "Undo", "arrow-u-up-left", Tone::Plain, "Ctrl+Z"),
        ("rd", "Redo", "arrow-u-up-right", Tone::Plain, "Ctrl+Y"),
        ("al", "Select all", "selection-all", Tone::Plain, "Ctrl+A"),
        ("fi", "Find", "magnifying-glass", Tone::Plain, "Ctrl+F"),
        ("sa", "Save", "floppy-disk", Tone::Blue, "Ctrl+S"),
        ("ta", "New tab", "plus-square", Tone::Green, "Ctrl+T"),
        ("ct", "Close tab", "x-square", Tone::Plain, "Ctrl+W"),
        ("rt", "Reopen tab", "arrow-counter-clockwise", Tone::Plain, "Ctrl+Shift+T"),
        ("wl", "Window left", "arrow-square-left", Tone::Violet, "Win+Left"),
        ("wr", "Window right", "arrow-square-right", Tone::Violet, "Win+Right"),
        ("aw", "All windows", "cards", Tone::Violet, "Win+Tab"),
    ] {
        edit.push(make.button(id, label, icon, tone, keys(shortcut), label));
    }
    make.more(&mut edit, "pa", Gesture::Hold, "history", keys("Win+V"), "Clipboard history");

    #[rustfmt::skip]
    let pages = vec![
        page("start", "Start", "squares-four", start,
            &["ck ck di st sp mu pw vo",
              "ck ck dl yt sc de lo vo",
              "no nn ca te tm se .. vo"],
            &["ck ck ck ck pw vo",
              "ck ck ck ck lo vo",
              "di st sp mu de vo",
              "dl yt sc no nn ..",
              "ca te tm se .. .."]),
        page("shortcuts", "Shortcuts", "keyboard", edit,
            &["co co pa pa cu un rd al",
              "co co pa pa fi sa .. ..",
              "ta ct rt .. wl wr aw .."],
            &["co co pa pa cu un",
              "co co pa pa rd al",
              "fi sa .. ta ct rt",
              "wl wr aw .. .. .."]),
    ];
    Deck::new(pages, make.actions)
}

fn open(target: &str) -> Action {
    Action::Open { target: target.into(), arguments: String::new() }
}

fn switch(program: &str) -> Action {
    Action::Switch { program: program.into(), open: program.into() }
}

fn keys(keys: &str) -> Action {
    Action::Keys { keys: keys.into() }
}

fn system(what: System) -> Action {
    Action::System { what }
}

/// Ctrl+N first, so that the text never lands in a note that is already open.
fn new_note() -> Action {
    let steps =
        vec![switch("notepad.exe"), keys("Ctrl+N"), Action::Wait { ms: 700 }, Action::Text { text: "Written by rustydeck.".into() }];
    Action::Macro { steps }
}

fn tile(id: &str, kind: Kind, label: &str, icon: &str, tone: Tone) -> Tile {
    Tile {
        id: id.into(),
        kind,
        label: label.into(),
        icon: icon.into(),
        picture: None,
        tone,
        background: Background::Glass,
        does: BTreeMap::new(),
        inside: Vec::new(),
        gauges: Vec::new(),
        channel: None,
        look: None,
        graph: true,
        heat: true,
    }
}

fn page(id: &str, name: &str, icon: &str, tiles: Vec<Tile>, wide: &Drawing, tall: &Drawing) -> Page {
    let place = |drawing: &Drawing| {
        let mut layout = draw(drawing);
        layout.retain(|id, _| tiles.iter().any(|t| t.id == *id));
        layout
    };
    Page {
        id: id.into(),
        name: name.into(),
        icon: icon.into(),
        size: Size::Normal,
        wallpaper: None,
        programs: Vec::new(),
        mixer: false,
        wide: place(wide),
        tall: place(tall),
        tiles,
    }
}

fn draw(rows: &Drawing) -> Layout {
    let mut layout = Layout::new();
    for (y, row) in (0..).zip(rows) {
        for (x, id) in (0..).zip(row.split_whitespace()).filter(|(_, id)| *id != "..") {
            let spot = layout.entry(id.into()).or_insert(Spot { x, y, w: 1, h: 1 });
            spot.w = spot.w.max(x - spot.x + 1);
            spot.h = spot.h.max(y - spot.y + 1);
        }
    }
    layout
}

#[derive(Default)]
struct Maker {
    actions: BTreeMap<String, Saved>,
}

impl Maker {
    fn action(&mut self, id: &str, name: &str, action: Action) -> String {
        self.actions.insert(id.into(), Saved { name: name.into(), action });
        id.into()
    }

    fn button(&mut self, id: &str, label: &str, icon: &str, tone: Tone, action: Action, name: &str) -> Tile {
        let action = self.action(&label.to_lowercase().replace(' ', "-"), name, action);
        Tile { does: BTreeMap::from([(Gesture::Tap, action)]), ..tile(id, Kind::Button, label, icon, tone) }
    }

    fn more(&mut self, tiles: &mut [Tile], tile: &str, gesture: Gesture, id: &str, action: Action, name: &str) {
        let id = self.action(id, name, action);
        tiles.iter_mut().find(|t| t.id == tile).expect("the tile is there").does.insert(gesture, id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_starter_pages_are_right_with_and_without_the_extra_apps() {
        for (installed, tiles) in [(true, 18), (false, 15)] {
            let deck = build(|_| installed);
            assert_eq!(deck.check(), Ok(()));
            assert_eq!(deck.pages[0].tiles.len(), tiles);
            let used = deck.pages.iter().flat_map(|p| &p.tiles).flat_map(|t| std::iter::once(t).chain(&t.inside));
            let used: std::collections::HashSet<_> = used.flat_map(|t| t.does.values()).collect();
            assert_eq!(used.len(), deck.actions.len(), "every action has a tile");
        }
    }
}
