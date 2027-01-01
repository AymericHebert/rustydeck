//! Shortcuts written as text, such as `Ctrl+Shift+S`.

/// One key, by what it does and not by where it is. Windows finds the right key for the owner's keyboard layout.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Key {
    /// A Windows virtual key code
    Code(u16),
    Char(char),
}

const MOST_KEYS: usize = 6;

#[rustfmt::skip]
const NAMES: [(&str, u16); 42] = [
    ("ctrl", 0x11), ("shift", 0x10), ("alt", 0x12), ("win", 0x5B),
    ("enter", 0x0D), ("tab", 0x09), ("esc", 0x1B), ("space", 0x20), ("backspace", 0x08), ("delete", 0x2E), ("insert", 0x2D),
    ("home", 0x24), ("end", 0x23), ("pageup", 0x21), ("pagedown", 0x22), ("left", 0x25), ("up", 0x26), ("right", 0x27), ("down", 0x28),
    ("printscreen", 0x2C), ("pause", 0x13), ("menu", 0x5D), ("capslock", 0x14), ("scrolllock", 0x91), ("numlock", 0x90),
    ("playpause", 0xB3), ("nexttrack", 0xB0), ("previoustrack", 0xB1), ("stopmedia", 0xB2),
    ("num0", 0x60), ("num1", 0x61), ("num2", 0x62), ("num3", 0x63), ("num4", 0x64), ("num5", 0x65), ("num6", 0x66), ("num7", 0x67),
    ("num8", 0x68), ("num9", 0x69), ("numplus", 0x6B), ("numminus", 0x6D), ("nummultiply", 0x6A),
];

/// The keys in the order to press them. `+` itself is written `Plus`.
pub fn parse(text: &str) -> Result<Vec<Key>, String> {
    let keys =
        text.split('+').map(|part| one(part.trim()).ok_or_else(|| format!("no key is called “{part}”"))).collect::<Result<Vec<_>, _>>()?;
    if keys.len() > MOST_KEYS {
        return Err(format!("more than {MOST_KEYS} keys"));
    }
    if keys.iter().enumerate().any(|(i, key)| keys[..i].contains(key)) {
        return Err("the same key twice".into());
    }
    Ok(keys)
}

fn one(name: &str) -> Option<Key> {
    let lower = name.to_ascii_lowercase();
    if lower == "plus" {
        return Some(Key::Char('+'));
    }
    if let Some((_, code)) = NAMES.iter().find(|(known, _)| *known == lower) {
        return Some(Key::Code(*code));
    }
    if let Some(n) = lower.strip_prefix('f').and_then(|n| n.parse::<u16>().ok()).filter(|n| (1..=24).contains(n)) {
        return Some(Key::Code(0x6F + n));
    }
    let mut letters = name.chars();
    match (letters.next(), letters.next()) {
        // Letters and digits have the same codes in every layout
        (Some(c), None) if c.is_ascii_alphanumeric() => Some(Key::Code(c.to_ascii_uppercase() as u16)),
        (Some(c), None) if !c.is_whitespace() && !c.is_control() => Some(Key::Char(c)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts() {
        let code = |codes: &[u16]| Ok(codes.iter().map(|c| Key::Code(*c)).collect());
        assert_eq!(parse("Ctrl+C"), code(&[0x11, 0x43]));
        assert_eq!(parse("ctrl + shift + Esc"), code(&[0x11, 0x10, 0x1B]));
        assert_eq!(parse("Win+PrintScreen"), code(&[0x5B, 0x2C]));
        assert_eq!(parse("F1"), code(&[0x70]));
        assert_eq!(parse("f24"), code(&[0x87]));
        assert_eq!(parse("F"), code(&[0x46]));
        assert_eq!(parse("Ctrl+Plus"), Ok(vec![Key::Code(0x11), Key::Char('+')]));
        assert_eq!(parse("Win+."), Ok(vec![Key::Code(0x5B), Key::Char('.')]));
        for wrong in ["", "Ctrl+", "Ctrl++", "Hello", "F25", "F0", "Ctrl+Ctrl", "A+B+C+D+E+F+G", "Ctrl+\n"] {
            assert!(parse(wrong).is_err(), "{wrong:?} should be refused");
        }
    }
}
