//! Pressing keys and typing.

use std::time::Duration;

use windows::Win32::UI::Input::KeyboardAndMouse::{
    INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
    MAPVK_VK_TO_VSC, MapVirtualKeyW, SendInput, VIRTUAL_KEY, VkKeyScanW,
};

use super::programs::administrator_in_front;
use crate::actions::{Done, explained, failed};
use crate::keys::Key;

/// Some programs, games above all, miss keys that are released at once.
const HELD: Duration = Duration::from_millis(30);
/// Typed in pieces, because slow programs lose letters that come all at once.
const PIECE: usize = 20;
const BETWEEN_PIECES: Duration = Duration::from_millis(8);

const TAB: u16 = 0x09;
const ENTER: u16 = 0x0D;
const SHIFT: u16 = 0x10;
const CTRL: u16 = 0x11;
const ALT: u16 = 0x12;

pub fn press(keys: &[Key]) -> Done {
    allowed()?;
    let mut codes = Vec::new();
    for key in keys {
        for code in codes_for(*key) {
            if !codes.contains(&code) {
                codes.push(code);
            }
        }
    }
    if codes.is_empty() {
        return failed("No such key here");
    }
    let down: Vec<_> = codes.iter().map(|code| key(*code, false)).collect();
    let up: Vec<_> = codes.iter().rev().map(|code| key(*code, true)).collect();
    let pressed = send(&down);
    std::thread::sleep(HELD);
    // Also when pressing failed halfway: a key must never stay down
    send(&up).and(pressed)
}

pub fn type_text(text: &str) -> Done {
    let units: Vec<u16> = text.replace("\r\n", "\n").encode_utf16().collect();
    for piece in units.chunks(PIECE) {
        // Checked for every piece: another window may come to the front meanwhile
        allowed()?;
        let inputs: Vec<_> = piece.iter().flat_map(|unit| [letter(*unit, false), letter(*unit, true)]).collect();
        send(&inputs)?;
        std::thread::sleep(BETWEEN_PIECES);
    }
    Ok(())
}

/// Windows silently drops keys for a program that runs as administrator. Say so instead.
fn allowed() -> Done {
    match administrator_in_front() {
        Some(program) => explained(
            "Blocked by Windows",
            format!("“{program}” runs as administrator, so Windows blocks keys from rustydeck while it is in front."),
        ),
        None => Ok(()),
    }
}

/// Lets rustydeck bring a window to the front. Windows allows that only to the program that made the last input.
/// This is a mouse movement of nothing at all.
pub fn claim_the_front() {
    let _ = send(&[INPUT { r#type: INPUT_MOUSE, ..Default::default() }]);
}

fn send(inputs: &[INPUT]) -> Done {
    let sent = unsafe { SendInput(inputs, size_of::<INPUT>() as i32) };
    if sent as usize == inputs.len() { Ok(()) } else { failed("Blocked by Windows") }
}

/// The key for this character in the owner's keyboard layout, after the keys it needs, such as Shift.
fn codes_for(key: Key) -> Vec<u16> {
    let c = match key {
        Key::Code(code) => return vec![code],
        Key::Char(c) => c,
    };
    let mut units = [0; 2];
    let [unit] = *c.encode_utf16(&mut units) else { return Vec::new() };
    let found = unsafe { VkKeyScanW(unit) };
    if found == -1 {
        return Vec::new();
    }
    let needs = (found >> 8) as u8;
    let with = [(1, SHIFT), (2, CTRL), (4, ALT)].into_iter().filter(|(bit, _)| needs & bit != 0).map(|(_, code)| code);
    with.chain([(found & 0xFF) as u16]).collect()
}

fn key(code: u16, up: bool) -> INPUT {
    // Games read the place on the keyboard, not the code
    let scan = unsafe { MapVirtualKeyW(code.into(), MAPVK_VK_TO_VSC) } as u16;
    // These share their place with a key on the number pad
    let extended = matches!(code, 0x21..=0x28 | 0x2C..=0x2E | 0x5B..=0x5D | 0xA6..=0xB7);
    let extended = if extended { KEYEVENTF_EXTENDEDKEY } else { KEYBD_EVENT_FLAGS(0) };
    keyboard(code, scan, extended, up)
}

fn letter(unit: u16, up: bool) -> INPUT {
    match char::from_u32(unit.into()) {
        Some('\n') => key(ENTER, up),
        Some('\t') => key(TAB, up),
        _ => keyboard(0, unit, KEYEVENTF_UNICODE, up),
    }
}

fn keyboard(code: u16, scan: u16, flags: KEYBD_EVENT_FLAGS, up: bool) -> INPUT {
    let flags = if up { flags | KEYEVENTF_KEYUP } else { flags };
    let ki = KEYBDINPUT { wVk: VIRTUAL_KEY(code), wScan: scan, dwFlags: flags, ..Default::default() };
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki } }
}
