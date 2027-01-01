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
const NAMES: [(&str, u16); 44] = [
    ("Ctrl", 0x11), ("Shift", 0x10), ("Alt", 0x12), ("Win", 0x5B),
    ("Enter", 0x0D), ("Tab", 0x09), ("Esc", 0x1B), ("Space", 0x20), ("Backspace", 0x08), ("Delete", 0x2E), ("Insert", 0x2D),
    ("Home", 0x24), ("End", 0x23), ("PageUp", 0x21), ("PageDown", 0x22), ("Left", 0x25), ("Up", 0x26), ("Right", 0x27), ("Down", 0x28),
    ("PrintScreen", 0x2C), ("Pause", 0x13), ("Menu", 0x5D), ("CapsLock", 0x14), ("ScrollLock", 0x91), ("NumLock", 0x90),
    ("PlayPause", 0xB3), ("NextTrack", 0xB0), ("PreviousTrack", 0xB1), ("StopMedia", 0xB2),
    ("Num0", 0x60), ("Num1", 0x61), ("Num2", 0x62), ("Num3", 0x63), ("Num4", 0x64), ("Num5", 0x65), ("Num6", 0x66), ("Num7", 0x67),
    ("Num8", 0x68), ("Num9", 0x69), ("NumPlus", 0x6B), ("NumMinus", 0x6D), ("NumMultiply", 0x6A), ("NumDivide", 0x6F), ("NumDecimal", 0x6E),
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
    if let Some((_, code)) = NAMES.iter().find(|(known, _)| known.eq_ignore_ascii_case(name)) {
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

/// How to write this key, if its name doesn't depend on the keyboard layout.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn name_of(code: u16) -> Option<String> {
    match code {
        0x70..=0x87 => Some(format!("F{}", code - 0x6F)),
        0x30..=0x39 | 0x41..=0x5A => char::from_u32(code.into()).map(String::from),
        _ => NAMES.iter().find(|(_, known)| *known == code).map(|(name, _)| name.to_string()),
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

    #[test]
    fn every_name_is_understood() {
        for code in 0..0xFF {
            if let Some(name) = name_of(code) {
                assert_eq!(parse(&name), Ok(vec![Key::Code(code)]), "{name}");
            }
        }
    }
}
