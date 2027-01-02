//! The deck as it is saved: pages, tiles, and the actions behind them.
//!
//! An action never changes. A tile that should do something else gets a new one, and those that no tile uses are forgotten.

use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::json;

use crate::actions::Action;
use crate::mixer::Channel;
use crate::pictures::PictureId;
use crate::stats::Gauge;
use crate::{starter, store};

/// Version 1 had no pictures, wallpapers and tile sizes. Version 2 had no music, no PC stats and no linked programs. Version 4 had no call
/// in Discord, and version 5 no rustymix. Older files are right as they are, because all of these may be missing.
pub const VERSION: u32 = 6;

const MOST_PAGES: usize = 20;
/// An open folder shows three tiles beside each other, and has to fit on the iPad.
const MOST_IN_FOLDER: usize = 9;
/// How many programs can bring up one page. The same as in `deck.svelte.ts`.
const MOST_PROGRAMS: usize = 20;
const LONGEST_NAME: usize = 40;
/// How long a tile can be held until it counts, in seconds. The same as in `web/src/deck/deck.svelte.ts`.
const HOLDS: [u8; 4] = [1, 3, 5, 10];
fn usual_hold() -> u8 {
    3
}

/// From how many °C a temperature is orange, and from how many it is red.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Limits {
    pub cpu: [u8; 2],
    pub gpu: [u8; 2],
}

impl Default for Limits {
    /// The same as in `web/src/deck/gauges.ts`
    fn default() -> Limits {
        Limits { cpu: [75, 90], gpu: [75, 85] }
    }
}

impl Limits {
    fn check(&self) -> Result<(), String> {
        let right = |[warm, hot]: [u8; 2]| 30 <= warm && warm < hot && hot <= 110;
        if right(self.cpu) && right(self.gpu) {
            Ok(())
        } else {
            Err("a temperature has to be orange before it is red, between 30 and 110 °C".into())
        }
    }
}

#[derive(Clone, Copy)]
pub struct Grid {
    pub cols: u8,
    pub rows: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Deck {
    version: u32,
    pub pages: Vec<Page>,
    #[serde(default)]
    pub wallpaper: Wallpaper,
    /// Light or dark, on the iPad and in the window on the PC
    #[serde(default)]
    pub theme: Theme,
    /// In seconds, one of `HOLDS`
    #[serde(default = "usual_hold")]
    pub hold: u8,
    #[serde(default)]
    pub limits: Limits,
    /// Behind the window on the PC
    #[serde(default)]
    pub pc_wallpaper: Wallpaper,
    pub actions: BTreeMap<String, Saved>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Saved {
    /// What the iPad shows: the iPad never gets the action itself
    pub name: String,
    #[serde(flatten)]
    pub action: Action,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Page {
    pub id: String,
    pub name: String,
    pub icon: String,
    #[serde(default)]
    pub size: Size,
    /// Missing if it is the same as the deck's
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wallpaper: Option<Wallpaper>,
    /// The page comes up by itself when one of these is in front. File names, such as `game.exe`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub programs: Vec<String>,
    /// The whole page is rustymix's mixer, and has no tiles
    #[serde(default, skip_serializing_if = "is_no")]
    pub mixer: bool,
    pub tiles: Vec<Tile>,
    /// Where the tiles are when the iPad lies sideways, and when it stands upright
    pub wide: Layout,
    pub tall: Layout,
}

/// What is behind the glass.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Wallpaper {
    /// The name of one that comes with rustydeck. The pages draw it, and show Hills for a name that they don't know.
    Ready(String),
    Picture(PictureId),
}

impl Default for Wallpaper {
    fn default() -> Wallpaper {
        Wallpaper::Ready("hills".into())
    }
}

impl Wallpaper {
    fn check(&self) -> Result<(), String> {
        match self {
            Wallpaper::Ready(name) => named(name),
            Wallpaper::Picture(_) => Ok(()),
        }
    }

    fn picture(&self) -> Option<&PictureId> {
        match self {
            Wallpaper::Ready(_) => None,
            Wallpaper::Picture(id) => Some(id),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    /// As each device has it
    #[default]
    System,
    Light,
    Dark,
}

/// How large the tiles of a page are. Smaller ones leave room for more.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Size {
    Large,
    #[default]
    Normal,
    Small,
}

impl Size {
    /// Sideways and upright. The same as in `deck.svelte.ts`.
    fn grids(self) -> [Grid; 2] {
        let grid = |cols, rows| Grid { cols, rows };
        match self {
            Size::Large => [grid(6, 4), grid(4, 6)],
            Size::Normal => [grid(8, 5), grid(6, 7)],
            Size::Small => [grid(9, 6), grid(7, 8)],
        }
    }
}

pub type Layout = BTreeMap<String, Spot>;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Spot {
    pub x: u8,
    pub y: u8,
    pub w: u8,
    pub h: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Tile {
    pub id: String,
    pub kind: Kind,
    pub label: String,
    pub icon: String,
    /// The owner's own, in place of the icon
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub picture: Option<PictureId>,
    pub tone: Tone,
    #[serde(default)]
    pub background: Background,
    /// The ID of the action for each gesture
    #[serde(default)]
    pub does: BTreeMap<Gesture, String>,
    /// The tiles in a folder
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub inside: Vec<Tile>,
    /// What a tile with PC stats shows, the most important first. Before version 4, it was one, named `gauge`.
    #[serde(default, alias = "gauge", deserialize_with = "one_or_several", skip_serializing_if = "Vec::is_empty")]
    pub gauges: Vec<Gauge>,
    /// Whose volume in rustymix a tile of the kind `channel` shows
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub channel: Option<Channel>,
    /// How it shows them. Missing for Duo.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub look: Option<Look>,
    /// Whether Duo also shows the last minute
    #[serde(default = "yes", skip_serializing_if = "is_yes")]
    pub graph: bool,
    /// Whether a warm temperature turns orange, and a hot one red
    #[serde(default = "yes", skip_serializing_if = "is_yes")]
    pub heat: bool,
}

/// The designs for PC stats.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Look {
    Duo,
    Rings,
    Bars,
    Lines,
}

fn one_or_several<'de, D: Deserializer<'de>>(from: D) -> Result<Vec<Gauge>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Either {
        One(Gauge),
        Several(Vec<Gauge>),
    }
    Ok(match Either::deserialize(from)? {
        Either::One(gauge) => vec![gauge],
        Either::Several(gauges) => gauges,
    })
}

fn yes() -> bool {
    true
}

fn is_yes(what: &bool) -> bool {
    *what
}

fn is_no(what: &bool) -> bool {
    !*what
}

/// Sliders and toggles show the PC's volume.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Button,
    Toggle,
    Slider,
    Clock,
    Folder,
    Stat,
    /// What plays on the PC
    Media,
    /// The call in Discord
    Voice,
    /// One volume in rustymix
    Channel,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tone {
    Plain,
    Coral,
    Blue,
    Violet,
    Green,
    Pink,
    Teal,
    Red,
    Orange,
    Yellow,
    Lime,
    Indigo,
    Magenta,
    Brown,
    Grey,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Background {
    #[default]
    Glass,
    /// Filled with the tile's colour
    Colour,
    /// Filled with the tile's picture
    Picture,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Gesture {
    Tap,
    Hold,
    Up,
    Down,
}

impl Deck {
    pub fn new(pages: Vec<Page>, actions: BTreeMap<String, Saved>) -> Deck {
        Deck {
            version: VERSION,
            pages,
            wallpaper: Wallpaper::default(),
            theme: Theme::default(),
            hold: usual_hold(),
            limits: Limits::default(),
            pc_wallpaper: Wallpaper::default(),
            actions,
        }
    }

    fn tiles(&self) -> impl Iterator<Item = &Tile> {
        self.pages.iter().flat_map(|p| &p.tiles).flat_map(|t| std::iter::once(t).chain(&t.inside))
    }

    fn forget_unused_actions(&mut self) {
        let used: HashSet<String> = self.tiles().flat_map(|t| t.does.values().cloned()).collect();
        self.actions.retain(|id, _| used.contains(id));
    }

    /// For pages from somewhere else: nothing of them may be mistaken for what is here already.
    pub fn new_ids(&mut self) {
        let new = || format!("{:016x}", rand::random::<u64>());
        let ids: BTreeMap<String, String> = self.actions.keys().map(|old| (old.clone(), new())).collect();
        self.actions = std::mem::take(&mut self.actions).into_iter().map(|(old, action)| (ids[&old].clone(), action)).collect();
        for page in &mut self.pages {
            page.id = new();
            for tile in page.tiles.iter_mut().flat_map(|t| std::iter::once(&mut t.does).chain(t.inside.iter_mut().map(|t| &mut t.does))) {
                tile.values_mut().for_each(|id| *id = ids[id].clone());
            }
        }
    }

    pub fn pictures(&self) -> HashSet<PictureId> {
        let pages = self.pages.iter().filter_map(|p| p.wallpaper.as_ref());
        let behind = pages.chain([&self.wallpaper, &self.pc_wallpaper]).filter_map(Wallpaper::picture);
        behind.chain(self.tiles().filter_map(|t| t.picture.as_ref())).cloned().collect()
    }

    pub fn check(&self) -> Result<(), String> {
        if !(1..=VERSION).contains(&self.version) {
            return Err(format!("version {} is not known", self.version));
        }
        self.wallpaper.check()?;
        self.pc_wallpaper.check()?;
        if !HOLDS.contains(&self.hold) {
            return Err(format!("a hold can't take {} seconds", self.hold));
        }
        self.limits.check()?;
        for (id, saved) in &self.actions {
            named(id)?;
            named(&saved.name)?;
            saved.action.check().map_err(|e| format!("{}: {e}", saved.name))?;
        }
        if self.pages.is_empty() || self.pages.len() > MOST_PAGES {
            return Err(format!("there must be 1 to {MOST_PAGES} pages"));
        }
        let mut ids = HashSet::new();
        for page in &self.pages {
            named(&page.id)?;
            named(&page.name)?;
            named(&page.icon)?;
            if !ids.insert(&page.id) {
                return Err("two pages have the same ID".into());
            }
            self.check_page(page).map_err(|e| format!("{}: {e}", page.name))?;
        }
        Ok(())
    }

    fn check_page(&self, page: &Page) -> Result<(), String> {
        if let Some(wallpaper) = &page.wallpaper {
            wallpaper.check()?;
        }
        if page.programs.len() > MOST_PROGRAMS {
            return Err(format!("up to {MOST_PROGRAMS} programs can bring up a page"));
        }
        if !page.programs.iter().all(|name| is_program_file(name)) {
            return Err("a linked program is not the name of a file".into());
        }
        if page.mixer && !page.tiles.is_empty() {
            return Err("a page with the mixer has no room for tiles".into());
        }
        for (layout, grid) in [&page.wide, &page.tall].into_iter().zip(page.size.grids()) {
            if layout.len() != page.tiles.len() || page.tiles.iter().any(|t| !layout.contains_key(&t.id)) {
                return Err("every tile needs one place".into());
            }
            tidy(layout, grid)?;
        }
        let mut ids = HashSet::new();
        for tile in page.tiles.iter().flat_map(|t| std::iter::once(t).chain(&t.inside)) {
            named(&tile.id)?;
            // The owner may empty this one while typing
            if tile.label.chars().count() > LONGEST_NAME {
                return Err("a name is too long".into());
            }
            named(&tile.icon)?;
            if !ids.insert(&tile.id) {
                return Err("two tiles have the same ID".into());
            }
            if tile.does.values().any(|action| !self.actions.contains_key(action)) {
                return Err("a tile has an action that does not exist".into());
            }
            if tile.gauges.is_empty() == (tile.kind == Kind::Stat) {
                return Err("a PC stat needs something to measure, and nothing else has that".into());
            }
            if tile.gauges.iter().collect::<HashSet<_>>().len() != tile.gauges.len() {
                return Err("a PC stat measures something twice".into());
            }
            if tile.channel.is_some() != (tile.kind == Kind::Channel) {
                return Err("a volume from rustymix needs to know which one, and nothing else has that".into());
            }
            let folder = tile.kind == Kind::Folder;
            if tile.inside.len() > if folder { MOST_IN_FOLDER } else { 0 } || tile.inside.iter().any(|t| t.kind != Kind::Button) {
                return Err("a folder holds up to 9 buttons, and nothing else holds tiles".into());
            }
        }
        Ok(())
    }

    /// The page that belongs to this program, such as `game.exe`. Windows doesn't care about capitals.
    fn page_for(&self, program: &str) -> Option<&Page> {
        let is_it = |name: &String| name.to_lowercase() == program.to_lowercase();
        self.pages.iter().find(|p| p.programs.iter().any(is_it))
    }

    fn is_automatic(&self) -> bool {
        self.pages.iter().any(|p| !p.programs.is_empty())
    }

    /// What a page gets. Only the editor sees what the actions start and type, and which programs bring up a page.
    /// An iPad gets the names of the actions, and whether any page comes up by itself.
    pub fn shown(&self, to_editor: bool) -> serde_json::Value {
        let shown = self.actions.iter().map(|(id, saved)| {
            let mut shown = if to_editor { json!(saved) } else { json!({ "name": saved.name }) };
            shown["confirm"] = saved.action.needs_a_yes().into();
            (id.clone(), shown)
        });
        let actions = shown.collect::<serde_json::Map<_, _>>();
        let mut pages = json!(self.pages);
        if !to_editor {
            for page in pages.as_array_mut().into_iter().flatten().filter_map(|p| p.as_object_mut()) {
                page.remove("programs");
            }
        }
        json!({
            "type": "deck",
            "pages": pages,
            "automatic": self.is_automatic(),
            "wallpaper": self.wallpaper,
            "theme": self.theme,
            "hold": self.hold,
            "limits": self.limits,
            "actions": actions,
        })
    }
}

/// What the editor changed.
#[derive(Deserialize)]
pub struct Changes {
    pub pages: Vec<Page>,
    pub wallpaper: Wallpaper,
    pub theme: Theme,
    pub hold: u8,
    pub limits: Limits,
    /// Those that are new. The PC has the others already.
    pub actions: BTreeMap<String, Saved>,
}

fn named(text: &str) -> Result<(), String> {
    let good = !text.trim().is_empty() && text.chars().count() <= LONGEST_NAME;
    good.then_some(()).ok_or_else(|| "a name is empty or too long".into())
}

/// `game.exe`, and never a path.
fn is_program_file(name: &str) -> bool {
    let odd = |c: char| c.is_control() || "\\/:*?\"<>|".contains(c);
    name.trim() == name && name.len() > 4 && name.len() <= 100 && name.to_lowercase().ends_with(".exe") && !name.contains(odd)
}

fn tidy(layout: &Layout, grid: Grid) -> Result<(), String> {
    let mut taken = HashSet::new();
    for spot in layout.values() {
        let fits = |at: u8, size: u8, most: u8| size > 0 && at.checked_add(size).is_some_and(|end| end <= most);
        if !fits(spot.x, spot.w, grid.cols) || !fits(spot.y, spot.h, grid.rows) {
            return Err("a tile sticks out".into());
        }
        for cell in (spot.x..spot.x + spot.w).flat_map(|x| (spot.y..spot.y + spot.h).map(move |y| (x, y))) {
            if !taken.insert(cell) {
                return Err("two tiles are in the same place".into());
            }
        }
    }
    Ok(())
}

/// The deck in memory and in its file.
pub struct DeckStore {
    file: PathBuf,
    now: Mutex<(u64, Deck)>,
}

impl DeckStore {
    /// Also gives a message for the owner if the file could not be used.
    pub fn load(file: PathBuf) -> (DeckStore, Option<String>) {
        let read = store::read(&file, Deck::check);
        let problem = read.as_ref().err().map(|why| format!("{why} You see the starter pages instead."));
        let deck = match read {
            Ok(Some(mut deck)) => {
                if deck.version < VERSION {
                    // For going back to an older rustydeck
                    let _ = std::fs::copy(&file, file.with_file_name(format!("deck-version-{}.json", deck.version)));
                    deck.version = VERSION;
                }
                deck
            }
            _ => {
                let deck = starter::deck();
                if let Err(e) = store::write(&file, &deck) {
                    log::error!("saving the starter pages: {e}");
                }
                deck
            }
        };
        (DeckStore { file, now: Mutex::new((1, deck)) }, problem)
    }

    /// The deck if it is newer than what this page has seen.
    pub fn newer_than(&self, seen: u64, to_editor: bool) -> Option<(u64, serde_json::Value)> {
        let now = self.now.lock().unwrap();
        (now.0 != seen).then(|| (now.0, now.1.shown(to_editor)))
    }

    pub fn pictures(&self) -> HashSet<PictureId> {
        self.now.lock().unwrap().1.pictures()
    }

    pub fn pc_wallpaper(&self) -> Wallpaper {
        self.now.lock().unwrap().1.pc_wallpaper.clone()
    }

    pub fn action(&self, id: &str) -> Option<Action> {
        self.now.lock().unwrap().1.actions.get(id).map(|saved| saved.action.clone())
    }

    /// The ID of the page that belongs to this program.
    pub fn page_for(&self, program: &str) -> Option<String> {
        self.now.lock().unwrap().1.page_for(program).map(|p| p.id.clone())
    }

    /// Whether any page comes up by itself.
    pub fn is_automatic(&self) -> bool {
        self.now.lock().unwrap().1.is_automatic()
    }

    /// Takes changes from the editor. Gives the number of this change.
    pub fn save(&self, new: Changes) -> Result<u64, String> {
        self.change(|deck| {
            deck.pages = new.pages;
            deck.wallpaper = new.wallpaper;
            deck.theme = new.theme;
            deck.hold = new.hold;
            deck.limits = new.limits;
            deck.actions.extend(new.actions);
            deck.forget_unused_actions();
        })
    }

    pub fn set_pc_wallpaper(&self, wallpaper: Wallpaper) -> Result<u64, String> {
        self.change(|deck| deck.pc_wallpaper = wallpaper)
    }

    fn change(&self, change: impl FnOnce(&mut Deck)) -> Result<u64, String> {
        let mut now = self.now.lock().unwrap();
        let mut deck = now.1.clone();
        change(&mut deck);
        deck.check()?;
        store::write(&self.file, &deck).map_err(|e| {
            log::error!("saving the deck: {e}");
            "the PC could not write the file".to_string()
        })?;
        *now = (now.0 + 1, deck);
        Ok(now.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::test_folder;

    fn save(store: &DeckStore, pages: Vec<Page>) -> Result<u64, String> {
        store.save(Changes {
            pages,
            wallpaper: Wallpaper::default(),
            theme: Theme::Dark,
            hold: 1,
            limits: Limits::default(),
            actions: BTreeMap::new(),
        })
    }

    fn pages(store: &DeckStore) -> Vec<Page> {
        store.now.lock().unwrap().1.pages.clone()
    }

    #[test]
    fn changes_are_still_there_after_a_restart() {
        let folder = test_folder("deck");
        let file = folder.join("deck.json");
        let (store, problem) = DeckStore::load(file.clone());
        assert_eq!(problem, None);
        let mut changed = pages(&store);
        changed[0].tiles[0].label = "Renamed é 🎮".into();
        assert_eq!(save(&store, changed.clone()), Ok(2));
        let (again, problem) = DeckStore::load(file);
        assert_eq!(problem, None);
        assert_eq!(pages(&again), changed);
        assert_eq!(again.now.lock().unwrap().1, store.now.lock().unwrap().1);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_broken_file_is_kept_and_the_deck_still_works() {
        let folder = test_folder("broken-deck");
        let file = folder.join("deck.json");
        let newer = serde_json::to_string(&Deck { version: VERSION + 1, ..starter::deck() }).unwrap();
        for (n, text) in ["{ not json", newer.as_str()].into_iter().enumerate() {
            std::fs::write(&file, text).unwrap();
            let (store, problem) = DeckStore::load(file.clone());
            assert!(problem.unwrap().contains("starter pages"));
            assert!(!pages(&store).is_empty());
            assert_eq!(std::fs::read_to_string(folder.join(format!("unreadable-{}-deck.json", n + 1))).unwrap(), text);
        }
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn wrong_pages_are_refused() {
        let folder = test_folder("wrong-deck");
        let (store, _) = DeckStore::load(folder.join("deck.json"));
        let good = pages(&store);
        let tile = good[0].tiles[0].id.clone();
        let other = good[0].tiles[1].id.clone();
        type Change<'a> = Box<dyn Fn(&mut Vec<Page>) + 'a>;
        let wrong: Vec<(&str, Change)> = vec![
            ("no pages", Box::new(|p| p.clear())),
            ("the same page twice", Box::new(|p| p.push(p[0].clone()))),
            ("sticks out", Box::new(|p| p[0].wide.get_mut(&tile).unwrap().x = 8)),
            ("far out", Box::new(|p| p[0].wide.get_mut(&tile).unwrap().w = 255)),
            ("no size", Box::new(|p| p[0].tall.get_mut(&tile).unwrap().h = 0)),
            ("overlap", Box::new(|p| *p[0].wide.get_mut(&tile).unwrap() = good[0].wide[&other])),
            ("no place", Box::new(|p| p[0].tall.remove(&tile).map_or((), |_| ()))),
            ("place without tile", Box::new(|p| p[0].tiles.remove(0).inside.clear())),
            ("unknown action", Box::new(|p| p[0].tiles[1].does.insert(Gesture::Tap, "format-c".into()).map_or((), |_| ()))),
            ("long name", Box::new(|p| p[0].tiles[0].label = "x".repeat(41))),
            ("no icon", Box::new(|p| p[0].tiles[0].icon.clear())),
            ("a path as a program", Box::new(|p| p[0].programs = vec![r"C:\game.exe".into()])),
            ("a program that is none", Box::new(|p| p[0].programs = vec!["game".into()])),
            ("too many programs", Box::new(|p| p[0].programs = vec!["game.exe".into(); 21])),
            ("a stat of nothing", Box::new(|p| p[0].tiles[0].kind = Kind::Stat)),
            ("a button that measures", Box::new(|p| p[0].tiles[1].gauges = vec![Gauge::Cpu])),
            (
                "a stat that measures something twice",
                Box::new(|p| {
                    p[0].tiles[0].kind = Kind::Stat;
                    p[0].tiles[0].gauges = vec![Gauge::Cpu, Gauge::Gpu, Gauge::Cpu];
                }),
            ),
            ("a volume of nothing", Box::new(|p| p[0].tiles[0].kind = Kind::Channel)),
            ("a button with a volume", Box::new(|p| p[0].tiles[1].channel = Some(Channel::Chat))),
            ("a mixer with tiles on it", Box::new(|p| p[0].mixer = true)),
            ("a clock with tiles inside", Box::new(|p| p[0].tiles[0].inside = vec![p[0].tiles[1].clone()])),
        ];
        for (name, change) in wrong {
            let mut pages = good.clone();
            change(&mut pages);
            assert!(save(&store, pages).is_err(), "{name} should be refused");
        }
        assert_eq!(pages(&store), good);
        assert!(save(&store, good).is_ok());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_stat_from_before_the_four_designs_comes_along() {
        let old = json!({ "id": "a", "kind": "stat", "label": "GPU", "icon": "cpu", "tone": "green", "gauge": "gpu-temperature", "graph": false });
        let tile: Tile = serde_json::from_value(old).unwrap();
        assert_eq!((tile.gauges.as_slice(), tile.look, tile.graph, tile.heat), ([Gauge::GpuTemperature].as_slice(), None, false, true));

        let new = json!({ "id": "a", "kind": "stat", "label": "GPU", "icon": "cpu", "tone": "green", "background": "glass", "does": {},
            "gauges": ["gpu", "gpu-temperature"], "look": "rings", "heat": false });
        assert_eq!(json!(serde_json::from_value::<Tile>(new.clone()).unwrap()), new);
    }

    #[test]
    fn an_ipad_never_sees_what_an_action_contains() {
        let secret = Saved { name: "Greeting".into(), action: Action::Text { text: "my secret".into() } };
        let mut deck = starter::deck();
        deck.actions.insert("greeting".into(), secret);
        let sent = deck.shown(false).to_string();
        assert!(sent.contains("Greeting") && !sent.contains("my secret"));
        assert!(deck.shown(true).to_string().contains("my secret"));
    }

    #[test]
    fn new_actions_are_kept_and_unused_ones_are_forgotten() {
        let folder = test_folder("new-actions");
        let (store, _) = DeckStore::load(folder.join("deck.json"));
        let with = |keys: &str| {
            let mut pages = pages(&store);
            pages[0].tiles[1].does = BTreeMap::from([(Gesture::Tap, "new".to_string())]);
            let action = Saved { name: "New".into(), action: Action::Keys { keys: keys.into() } };
            Changes {
                pages,
                wallpaper: Wallpaper::Ready("waves".into()),
                theme: Theme::Light,
                hold: 10,
                limits: Limits { cpu: [80, 95], gpu: [70, 80] },
                actions: BTreeMap::from([("new".into(), action)]),
            }
        };
        assert!(store.action("downloads").is_some());
        assert!(store.save(with("Ctrl+Nothing")).unwrap_err().contains("no key is called"));
        assert!(store.action("new").is_none(), "nothing of a refused change stays");
        store.save(with("Ctrl+K")).unwrap();
        assert!(store.action("new").is_some());
        assert!(store.action("downloads").is_none(), "its tile does something else now");
        assert!(store.action("youtube").is_some());
        let (again, _) = DeckStore::load(folder.join("deck.json"));
        assert_eq!(again.now.lock().unwrap().1, store.now.lock().unwrap().1);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_deck_from_before_the_editor_comes_along() {
        let folder = test_folder("version-1");
        let file = folder.join("deck.json");
        // As 0.4.1 wrote it
        let old = r#"{"version":1,"pages":[{"id":"p","name":"Mine","icon":"star","tiles":[{"id":"t","kind":"button","label":"Copy","icon":"copy",
            "tone":"coral","does":{"tap":"copy"}}],"wide":{"t":{"x":7,"y":4,"w":1,"h":1}},"tall":{"t":{"x":5,"y":6,"w":1,"h":1}}}],
            "actions":{"copy":{"name":"Copy","do":"keys","keys":"Ctrl+C"}}}"#;
        std::fs::write(&file, old).unwrap();
        let (store, problem) = DeckStore::load(file);
        assert_eq!(problem, None);
        assert_eq!(pages(&store)[0].name, "Mine");
        assert!(store.action("copy").is_some());
        assert_eq!(store.now.lock().unwrap().1.theme, Theme::System);
        assert_eq!(store.now.lock().unwrap().1.hold, 3, "as the owner wants it, also for a deck from before");
        assert_eq!(store.now.lock().unwrap().1.limits, Limits { cpu: [75, 90], gpu: [75, 85] });
        assert_eq!(std::fs::read_to_string(folder.join("deck-version-1.json")).unwrap(), old);
        save(&store, pages(&store)).unwrap();
        assert!(std::fs::read_to_string(folder.join("deck.json")).unwrap().contains("\"version\": 6"));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_deck_from_every_version_before_comes_along() {
        for version in [2, 3, 4, 5] {
            let folder = test_folder(&format!("version-{version}"));
            let file = folder.join("deck.json");
            let mut old = json!(starter::deck());
            old["version"] = version.into();
            std::fs::write(&file, old.to_string()).unwrap();
            let (store, problem) = DeckStore::load(file);
            assert_eq!(problem, None);
            assert_eq!(pages(&store), starter::deck().pages);
            assert_eq!(std::fs::read_to_string(folder.join(format!("deck-version-{version}.json"))).unwrap(), old.to_string());
            std::fs::remove_dir_all(folder).unwrap();
        }
    }

    #[test]
    fn a_program_brings_up_its_page_and_the_ipad_never_hears_its_name() {
        let mut deck = starter::deck();
        assert_eq!(deck.shown(false)["automatic"], false);
        deck.pages[1].programs = vec!["My Game.exe".into()];
        assert_eq!(deck.check(), Ok(()));
        assert_eq!(deck.page_for("my game.EXE").map(|p| p.id.as_str()), Some("shortcuts"));
        assert!(deck.page_for("game.exe").is_none());
        let sent = deck.shown(false);
        assert_eq!(sent["automatic"], true);
        assert!(!sent.to_string().contains("My Game"));
        assert!(deck.shown(true).to_string().contains("My Game"));
    }

    #[test]
    fn a_hold_takes_one_of_four_times() {
        let mut deck = starter::deck();
        for hold in HOLDS {
            deck.hold = hold;
            assert_eq!(deck.check(), Ok(()));
        }
        deck.hold = 0;
        assert!(deck.check().unwrap_err().contains("hold"));
        deck.hold = usual_hold();
        for wrong in [[90, 75], [80, 80], [20, 80], [80, 120]] {
            deck.limits = Limits { cpu: wrong, ..Limits::default() };
            assert!(deck.check().unwrap_err().contains("temperature"), "{wrong:?}");
        }
    }

    #[test]
    fn every_picture_in_use_is_known() {
        let id = |c: &str| PictureId::try_from(c.repeat(32)).unwrap();
        let mut deck = starter::deck();
        assert!(deck.pictures().is_empty());
        deck.wallpaper = Wallpaper::Picture(id("a"));
        deck.pc_wallpaper = Wallpaper::Picture(id("b"));
        deck.pages[1].wallpaper = Some(Wallpaper::Picture(id("c")));
        deck.pages[0].tiles[0].picture = Some(id("d"));
        deck.pages[0].tiles.iter_mut().find(|t| t.kind == Kind::Folder).unwrap().inside[0].picture = Some(id("e"));
        assert_eq!(deck.pictures(), ["a", "b", "c", "d", "e"].map(id).into());
    }
}
