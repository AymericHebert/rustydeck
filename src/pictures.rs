//! The owner's own pictures: on tiles, and as wallpaper. Each is a file named after its contents, so the same picture is kept only once.

use std::collections::HashSet;
use std::path::PathBuf;

use imagesize::ImageType;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// The pages make pictures smaller before they send them. This is for everything else, such as an imported file.
pub const LARGEST: usize = 6 * 1024 * 1024;
const MOST_PIXELS_ACROSS: usize = 4096;
const MOST_PICTURES: usize = 2000;

/// 32 hexadecimal digits. Nothing else can become one, so it is safe as a file name.
#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "String")]
pub struct PictureId(String);

impl TryFrom<String> for PictureId {
    type Error = &'static str;
    fn try_from(text: String) -> Result<PictureId, Self::Error> {
        let good = text.len() == 32 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
        if good { Ok(PictureId(text)) } else { Err("not the ID of a picture") }
    }
}

impl PictureId {
    pub fn of(bytes: &[u8]) -> PictureId {
        PictureId(Sha256::digest(bytes)[..16].iter().map(|b| format!("{b:02x}")).collect())
    }
}

pub struct Pictures {
    folder: PathBuf,
}

impl Pictures {
    pub fn new(folder: PathBuf) -> Pictures {
        Pictures { folder }
    }

    pub fn add(&self, bytes: &[u8]) -> Result<PictureId, String> {
        if bytes.len() > LARGEST {
            return Err("This picture is too large.".into());
        }
        kind(bytes).ok_or("This is not a picture that rustydeck knows.")?;
        let size = imagesize::blob_size(bytes).map_err(|_| "This picture is damaged.")?;
        if size.width.max(size.height) > MOST_PIXELS_ACROSS || size.width.min(size.height) == 0 {
            return Err("This picture is too large.".into());
        }
        let id = PictureId::of(bytes);
        let file = self.folder.join(&id.0);
        if file.exists() {
            return Ok(id);
        }
        let write = || {
            std::fs::create_dir_all(&self.folder)?;
            if std::fs::read_dir(&self.folder)?.count() >= MOST_PICTURES {
                return Ok(false);
            }
            // A power cut must not leave half a picture under the right name
            let new = self.folder.join(format!("{}.new", id.0));
            std::fs::write(&new, bytes)?;
            std::fs::rename(new, &file).map(|()| true)
        };
        match write() {
            Ok(true) => Ok(id),
            Ok(false) => Err("There are too many pictures. Restart rustydeck, which removes those that are not used.".into()),
            Err(e) => {
                let e: std::io::Error = e;
                log::error!("saving a picture: {e}");
                Err("The PC could not save the picture.".into())
            }
        }
    }

    /// The picture, and what kind it is.
    pub fn read(&self, id: &PictureId) -> Option<(Vec<u8>, &'static str)> {
        let bytes = std::fs::read(self.folder.join(&id.0)).ok()?;
        let kind = kind(&bytes)?;
        Some((bytes, kind))
    }

    /// Removes the pictures that nothing uses. Only for the start: while somebody edits, Undo may bring one back.
    pub fn sweep(&self, used: &HashSet<PictureId>) {
        for entry in std::fs::read_dir(&self.folder).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let ours = PictureId::try_from(name.trim_end_matches(".new").to_string());
            // Anything else in this folder is the owner's
            if ours.is_ok_and(|id| name.ends_with(".new") || !used.contains(&id)) {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
}

/// Only kinds that hold nothing but pixels. An SVG could hold a script.
pub fn kind(bytes: &[u8]) -> Option<&'static str> {
    match imagesize::image_type(bytes).ok()? {
        ImageType::Png => Some("image/png"),
        ImageType::Jpeg => Some("image/jpeg"),
        ImageType::Webp => Some("image/webp"),
        _ => None,
    }
}

/// From red, green, blue and alpha of each pixel.
pub fn png(width: u32, height: u32, pixels: &[u8]) -> Result<Vec<u8>, png::EncodingError> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header()?;
    writer.write_image_data(pixels)?;
    writer.finish()?;
    Ok(out)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::store::test_folder;

    pub const PICTURE: &[u8] = include_bytes!("../assets/icon/web-192.png");

    #[test]
    fn only_pictures_are_kept_and_only_while_they_are_used() {
        let folder = test_folder("pictures");
        let pictures = Pictures::new(folder.join("pictures"));
        let id = pictures.add(PICTURE).unwrap();
        assert_eq!(pictures.add(PICTURE), Ok(id.clone()));
        assert_eq!(pictures.read(&id), Some((PICTURE.to_vec(), "image/png")));

        let mut huge = PICTURE.to_vec();
        // The width in a PNG's header
        huge[16..20].copy_from_slice(&100_000u32.to_be_bytes());
        for wrong in [b"<svg xmlns='http://www.w3.org/2000/svg'/>".as_slice(), b"<script>", b"", &PICTURE[..12], &huge, &[0; LARGEST + 1]] {
            assert!(pictures.add(wrong).is_err());
        }

        std::fs::write(folder.join("pictures/holiday.png"), "the owner's own file").unwrap();
        pictures.sweep(&HashSet::from([id.clone()]));
        assert!(pictures.read(&id).is_some());
        pictures.sweep(&HashSet::new());
        assert!(pictures.read(&id).is_none());
        assert!(folder.join("pictures/holiday.png").exists());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn an_id_is_never_a_path() {
        for wrong in ["", "../deck.json", "ABCDEF00112233445566778899aabbcc", "0123456789abcdef0123456789abcde/"] {
            assert!(PictureId::try_from(wrong.to_string()).is_err(), "{wrong:?} should be refused");
        }
    }
}
