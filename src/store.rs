//! Settings files. A file that can't be read is set aside, never overwritten.

use std::io::{ErrorKind, Write};
use std::path::Path;

use serde::Serialize;
use serde::de::DeserializeOwned;

/// Reads a file, or `None` if there is none yet. `good` says what is wrong with the contents, if anything.
/// A file that is not good is renamed, and the error says so in words for the owner.
pub fn read<T: DeserializeOwned>(file: &Path, good: impl Fn(&T) -> Result<(), String>) -> Result<Option<T>, String> {
    let text = match std::fs::read(file) {
        Ok(text) => text,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(set_aside(file, &e.to_string())),
    };
    let found = serde_json::from_slice(&text).map_err(|e| e.to_string()).and_then(|found| good(&found).map(|()| found));
    found.map(Some).map_err(|why| set_aside(file, &why))
}

fn set_aside(file: &Path, why: &str) -> String {
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    // Never over an older one: that may be the only good copy
    let free = (1..1000).map(|n| file.with_file_name(format!("unreadable-{n}-{name}"))).find(|f| !f.exists());
    let moved = free.and_then(|to| std::fs::rename(file, &to).ok().map(|()| to));
    log::warn!("{name} can't be used: {why}");
    match moved {
        Some(to) => format!("{name} could not be read. It is kept as {}.", to.file_name().unwrap_or_default().to_string_lossy()),
        None => format!("{name} could not be read."),
    }
}

/// Whether an unreadable copy of this file is being kept.
pub fn has_set_aside(folder: &Path, name: &str) -> bool {
    let kept = |file: &str| file.starts_with("unreadable-") && file.ends_with(&format!("-{name}"));
    std::fs::read_dir(folder).into_iter().flatten().flatten().any(|e| kept(&e.file_name().to_string_lossy()))
}

/// Writes beside the old file first, so that a power cut leaves the old or the new one, never half of each.
pub fn write<T: Serialize>(file: &Path, contents: &T) -> std::io::Result<()> {
    let new = file.with_extension("new");
    let mut out = std::fs::File::create(&new)?;
    out.write_all(&serde_json::to_vec_pretty(contents)?)?;
    out.sync_all()?;
    drop(out);
    std::fs::rename(new, file)
}

#[cfg(test)]
pub fn test_folder(name: &str) -> std::path::PathBuf {
    let folder = std::env::temp_dir().join(format!("rustydeck-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&folder);
    std::fs::create_dir_all(&folder).unwrap();
    folder
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_cannot_be_read_is_kept() {
        let folder = test_folder("store");
        let file = folder.join("a.json");
        let any = |_: &u32| Ok(());
        assert_eq!(read::<u32>(&file, any), Ok(None));
        assert!(!has_set_aside(&folder, "a.json"));
        write(&file, &7).unwrap();
        write(&file, &8).unwrap();
        assert_eq!(read(&file, any), Ok(Some(8)));
        for n in 1..=2 {
            std::fs::write(&file, format!("broken {n}")).unwrap();
            assert!(read::<u32>(&file, any).is_err());
            assert!(!file.exists());
            assert_eq!(std::fs::read_to_string(folder.join(format!("unreadable-{n}-a.json"))).unwrap(), format!("broken {n}"));
        }
        assert!(has_set_aside(&folder, "a.json") && !has_set_aside(&folder, "b.json"));
        write(&file, &9).unwrap();
        assert!(read::<u32>(&file, |_| Err("made by a newer version".into())).is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
