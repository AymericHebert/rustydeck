//! Who is in the voice call and what they do, from what Discord reports.

use serde::Serialize;
use serde_json::Value;

/// Discord goes up to twice as loud.
pub const LOUDEST: u16 = 200;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Call {
    #[serde(skip)]
    pub channel: String,
    /// The name of the voice channel. In a private call, who else is there
    pub title: String,
    /// The name of the server. Empty in a private call
    pub server: String,
    /// When the owner joined, in seconds since 1970, if rustydeck saw it
    pub since: Option<u64>,
    pub people: Vec<Person>,
    #[serde(skip)]
    named: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Person {
    pub id: String,
    pub name: String,
    /// The part of an address that the picture has
    pub face: Option<String>,
    pub me: bool,
    pub muted: bool,
    pub deaf: bool,
    pub talking: bool,
    /// Shares the screen. Discord tells it only about the owner.
    pub live: bool,
    /// In percent, up to `LOUDEST`
    pub volume: u16,
}

impl Person {
    fn read(state: &Value, me: &str) -> Option<Person> {
        let user = &state["user"];
        let id = user["id"].as_str().filter(|id| is_id(id))?;
        let names = [&state["nick"], &user["global_name"], &user["username"]];
        let name = names.into_iter().filter_map(Value::as_str).find(|n| !n.trim().is_empty()).unwrap_or("Somebody");
        let picture =
            user["avatar"].as_str().filter(|p| (1..=40).contains(&p.len()) && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'));
        let any = |what: &[&str]| what.iter().any(|w| state["voice_state"][w] == true);
        Some(Person {
            id: id.into(),
            name: name.chars().take(60).collect(),
            face: picture.map(|p| format!("{id}/{p}")),
            me: id == me,
            muted: any(&["mute", "self_mute", "suppress"]),
            deaf: any(&["deaf", "self_deaf"]),
            volume: state["volume"].as_f64().unwrap_or(100.0).round().clamp(0.0, LOUDEST.into()) as u16,
            ..Person::default()
        })
    }
}

/// Discord's IDs are long numbers.
pub fn is_id(text: &str) -> bool {
    (15..=20).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_digit())
}

impl Call {
    /// Reads what Discord says about a channel.
    pub fn read(id: &str, channel: &Value, server: String, me: &str, since: Option<u64>) -> Call {
        let title = channel["name"].as_str().unwrap_or_default().trim().to_owned();
        let named = !title.is_empty();
        let mut call = Call { channel: id.into(), title, server, since, named, ..Call::default() };
        for state in channel["voice_states"].as_array().into_iter().flatten() {
            call.put(state, me);
        }
        call
    }

    /// Somebody came, or changed something.
    pub fn put(&mut self, state: &Value, me: &str) {
        let Some(new) = Person::read(state, me) else { return };
        match self.people.iter_mut().find(|p| p.id == new.id) {
            Some(old) => *old = Person { talking: old.talking, ..new },
            None => self.people.push(new),
        }
        self.name_it();
    }

    pub fn remove(&mut self, state: &Value) {
        self.people.retain(|p| state["user"]["id"] != p.id.as_str());
        self.name_it();
    }

    pub fn talks(&mut self, person: &Value, talking: bool) {
        if let Some(person) = self.people.iter_mut().find(|p| person == p.id.as_str()) {
            person.talking = talking;
        }
    }

    /// Somebody other than the owner.
    pub fn other(&mut self, id: &str) -> Option<&mut Person> {
        self.people.iter_mut().find(|p| p.id == id && !p.me)
    }

    /// A private call has no name. It keeps the last one when the other person leaves.
    fn name_it(&mut self) {
        let others: Vec<_> = self.people.iter().filter(|p| !p.me).map(|p| p.name.as_str()).collect();
        if !self.named && !others.is_empty() {
            self.title = others.join(", ");
        }
    }

    /// As the deck shows it: the owner comes last, with what Discord says about the owner's own microphone.
    pub fn shown(&self, muted: bool, deaf: bool, live: bool) -> Call {
        let mut call = self.clone();
        call.people.sort_by_key(|p| p.me);
        for person in &mut call.people {
            if person.me {
                person.muted |= muted || deaf;
                person.deaf |= deaf;
                person.live = live;
            }
            person.muted |= person.deaf;
            person.talking &= !person.muted;
        }
        call
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const ME: &str = "111111111111111111";
    const MIRA: &str = "222222222222222222";

    fn state(id: &str, name: &str) -> Value {
        json!({ "nick": null, "volume": 100, "user": { "id": id, "username": name, "avatar": null }, "voice_state": {} })
    }

    fn call(name: &str) -> Call {
        let channel = json!({ "name": name, "voice_states": [state(ME, "me"), state(MIRA, "mira")] });
        Call::read("333333333333333333", &channel, String::new(), ME, None)
    }

    #[test]
    fn people_come_change_and_go() {
        let mut call = call("Den");
        call.talks(&json!(MIRA), true);
        let mut louder = state(MIRA, "mira");
        louder["nick"] = "Mira".into();
        louder["volume"] = 250.4.into();
        louder["user"]["avatar"] = "a_0123".into();
        call.put(&louder, ME);
        let mira = &call.people[1];
        assert_eq!((mira.name.as_str(), mira.volume, mira.talking), ("Mira", LOUDEST, true));
        assert_eq!(mira.face.as_deref(), Some("222222222222222222/a_0123"));
        call.put(&state("444444444444444444", "tobi"), ME);
        call.remove(&louder);
        assert_eq!(call.people.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["me", "tobi"]);
        assert!(call.other(ME).is_none() && call.other(MIRA).is_none());
        assert_eq!(call.title, "Den");
    }

    #[test]
    fn a_private_call_is_named_after_the_others() {
        let mut call = call("");
        assert_eq!(call.title, "mira");
        call.remove(&state(MIRA, "mira"));
        assert_eq!(call.title, "mira");
    }

    /// Discord says `mute: false` while deafened.
    #[test]
    fn deafened_is_also_muted() {
        let mut call = call("Den");
        call.talks(&json!(ME), true);
        call.talks(&json!(MIRA), true);
        let shown = call.shown(false, true, true);
        assert!(shown.people[1].me && shown.people[1].muted && shown.people[1].deaf && shown.people[1].live && !shown.people[1].talking);
        assert!(!shown.people[0].muted && !shown.people[0].live && shown.people[0].talking);
    }

    #[test]
    fn nothing_odd_becomes_part_of_an_address() {
        let mut odd = state(MIRA, "mira");
        for picture in ["../../secret", "a?b", "", "a/b"] {
            odd["user"]["avatar"] = picture.into();
            assert_eq!(Person::read(&odd, ME).unwrap().face, None, "{picture}");
        }
        odd["user"]["id"] = "../1".into();
        assert!(Person::read(&odd, ME).is_none());
    }
}
