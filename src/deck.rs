//! The deck as it is saved: pages, tiles, and the actions behind them. The iPad may change pages, never actions.

use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::actions::Action;
use crate::{starter, store};

const VERSION: u32 = 1;
pub const WIDE: Grid = Grid { cols: 8, rows: 5 };
pub const TALL: Grid = Grid { cols: 6, rows: 7 };

const MOST_PAGES: usize = 20;
/// An open folder shows three tiles beside each other, and has to fit on the iPad.
const MOST_IN_FOLDER: usize = 9;
const LONGEST_NAME: usize = 40;

#[derive(Clone, Copy)]
pub struct Grid {
    pub cols: u8,
    pub rows: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Deck {
    version: u32,
    pub pages: Vec<Page>,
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
    pub tiles: Vec<Tile>,
    /// Where the tiles are when the iPad lies sideways, and when it stands upright
    pub wide: Layout,
    pub tall: Layout,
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
    pub tone: Tone,
    /// The ID of the action for each gesture
    #[serde(default)]
    pub does: BTreeMap<Gesture, String>,
    /// The tiles in a folder
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub inside: Vec<Tile>,
}

/// Sliders and toggles show the PC's volume, until there is more to show.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Button,
    Toggle,
    Slider,
    Clock,
    Folder,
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
        Deck { version: VERSION, pages, actions }
    }

    pub fn check(&self) -> Result<(), String> {
        if self.version != VERSION {
            return Err(format!("version {} is not known", self.version));
        }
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
        for (layout, grid) in [(&page.wide, WIDE), (&page.tall, TALL)] {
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
            let folder = tile.kind == Kind::Folder;
            if tile.inside.len() > if folder { MOST_IN_FOLDER } else { 0 } || tile.inside.iter().any(|t| t.kind != Kind::Button) {
                return Err("a folder holds up to 9 buttons, and nothing else holds tiles".into());
            }
        }
        Ok(())
    }

    /// What the iPad gets: the names of the actions, without what they start or type.
    pub fn for_ipad(&self) -> serde_json::Value {
        let names = self.actions.iter().map(|(id, a)| (id.clone(), json!({ "name": a.name, "confirm": a.action.needs_a_yes() })));
        json!({ "type": "deck", "pages": self.pages, "actions": names.collect::<serde_json::Map<_, _>>() })
    }
}

fn named(text: &str) -> Result<(), String> {
    let good = !text.trim().is_empty() && text.chars().count() <= LONGEST_NAME;
    good.then_some(()).ok_or_else(|| "a name is empty or too long".into())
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
            Ok(Some(deck)) => deck,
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

    /// The deck for the iPad if it is newer than what that iPad has seen.
    pub fn newer_than(&self, seen: u64) -> Option<(u64, serde_json::Value)> {
        let now = self.now.lock().unwrap();
        (now.0 != seen).then(|| (now.0, now.1.for_ipad()))
    }

    pub fn action(&self, id: &str) -> Option<Action> {
        self.now.lock().unwrap().1.actions.get(id).map(|saved| saved.action.clone())
    }

    /// Takes new pages from an iPad. The actions stay as they are. Gives the number of this change.
    pub fn save(&self, pages: Vec<Page>) -> Result<u64, String> {
        let mut now = self.now.lock().unwrap();
        let deck = Deck { pages, ..now.1.clone() };
        deck.check()?;
        store::write(&self.file, &deck).map_err(|e| {
            log::error!("saving the pages: {e}");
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
        assert_eq!(store.save(changed.clone()), Ok(2));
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
        let newer = serde_json::to_string(&Deck { version: 2, ..starter::deck() }).unwrap();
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
            ("a clock with tiles inside", Box::new(|p| p[0].tiles[0].inside = vec![p[0].tiles[1].clone()])),
        ];
        for (name, change) in wrong {
            let mut pages = good.clone();
            change(&mut pages);
            assert!(store.save(pages).is_err(), "{name} should be refused");
        }
        assert_eq!(pages(&store), good);
        assert!(store.save(good).is_ok());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn the_ipad_never_sees_what_an_action_contains() {
        let secret = Saved { name: "Greeting".into(), action: Action::Text { text: "my secret".into() } };
        let mut deck = starter::deck();
        deck.actions.insert("greeting".into(), secret);
        let sent = deck.for_ipad().to_string();
        assert!(sent.contains("Greeting") && !sent.contains("my secret"));
    }
}
