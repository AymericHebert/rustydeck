//! Real keys into a real window. They need a desktop that isn't locked, and nobody else using it.

use std::sync::mpsc;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DispatchMessageW, ES_MULTILINE, GetMessageW, GetWindowTextW, MSG, PostMessageW, SendMessageW, TranslateMessage,
    WINDOW_EX_STYLE, WINDOW_STYLE, WM_CLOSE, WM_SETTEXT, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
};
use windows::core::w;

use super::*;
use crate::actions::Action;
use crate::keys;

/// A window that is nothing but a text field. Its title is its text.
fn text_field() -> HWND {
    let (give, take) = mpsc::channel();
    std::thread::spawn(move || unsafe {
        let program = GetModuleHandleW(None).unwrap();
        let style = WS_OVERLAPPEDWINDOW | WS_VISIBLE | WINDOW_STYLE(ES_MULTILINE as u32);
        let window =
            CreateWindowExW(WINDOW_EX_STYLE(0), w!("EDIT"), w!("old"), style, 50, 50, 500, 300, None, None, Some(program.into()), None);
        give.send(window.unwrap().0 as isize).unwrap();
        let mut message = MSG::default();
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    });
    HWND(take.recv().unwrap() as *mut _)
}

fn text(window: HWND) -> String {
    let mut buffer = [0u16; 500];
    let length = unsafe { GetWindowTextW(window, &mut buffer) };
    String::from_utf16_lossy(&buffer[..length as usize])
}

fn wait_for(window: HWND, wanted: &str) {
    let start = Instant::now();
    while text(window) != wanted {
        assert!(start.elapsed() < Duration::from_secs(5), "{:?} is not {wanted:?}", text(window));
        std::thread::sleep(Duration::from_millis(20));
    }
}

fn close(window: HWND) {
    let _ = unsafe { PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0)) };
}

/// One test, because there is only one keyboard.
#[test]
fn keys_text_and_windows() {
    assert_eq!(locked(), None);

    let program = std::env::current_exe().unwrap().file_name().unwrap().to_string_lossy().into_owned();
    let field = text_field();
    assert_eq!(bring_to_front(&program), Ok(true));
    unsafe { SendMessageW(field, WM_SETTEXT, None, Some(LPARAM(w!("").0 as isize))) };

    type_text("Ça marche: 100 % 🎮\nsecond\tline").unwrap();
    wait_for(field, "Ça marche: 100 % 🎮\r\nsecond\tline");
    // A key with modifiers, a key beside the number pad, and a character that may need Shift
    press(&keys::parse("Ctrl+Home").unwrap()).unwrap();
    press(&keys::parse("Shift+End").unwrap()).unwrap();
    press(&keys::parse("?").unwrap()).unwrap();
    wait_for(field, "?\r\nsecond\tline");
    press(&keys::parse("a").unwrap()).unwrap();
    wait_for(field, "?a\r\nsecond\tline");

    // Notepad isn't open, then it is, and then something else is in front
    assert_eq!(bring_to_front("notepad.exe"), Ok(false));
    let notepad = Action::Switch { program: "notepad.exe".into(), open: "notepad.exe".into() };
    assert_eq!(notepad.run(), Ok(()));
    let window = unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() };
    assert_ne!(window, field);
    assert_eq!(bring_to_front(&program), Ok(true));
    assert_eq!(notepad.run(), Ok(()));
    assert_eq!(unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() }, window);
    close(window);
    close(field);
}

#[test]
fn what_is_not_there() {
    let missing = open_target(r"C:\nothing\here.exe", "").unwrap_err();
    assert_eq!(missing.reason, "Not found on the PC");
    assert_eq!(bring_to_front("nothing-here.exe"), Ok(false));
    assert!(!handles("rustydeck-nothing"));
}

#[test]
fn volume_goes_where_it_is_put() {
    // GitHub's PCs have no sound device
    let Some(before) = volume() else { return eprintln!("SKIPPED: no sound device") };
    set_volume(0.35).unwrap();
    set_muted(!before.muted).unwrap();
    let now = volume().unwrap();
    set_volume(before.level).unwrap();
    set_muted(before.muted).unwrap();
    assert_eq!((now.level, now.muted), (0.35, !before.muted));
}
