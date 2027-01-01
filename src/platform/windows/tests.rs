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

    shortcut_window();
    file_window();
    a_program_from_the_start_menu(&program);
}

fn title_in_front() -> String {
    text(unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() })
}

fn wait_until(what: &str, mut there: impl FnMut() -> bool) {
    let start = Instant::now();
    while !there() {
        assert!(start.elapsed() < Duration::from_secs(15), "{what} did not happen. In front: {:?}", title_in_front());
        std::thread::sleep(Duration::from_millis(50));
    }
    std::thread::sleep(Duration::from_millis(300));
}

fn shortcut_window() {
    for keys in ["Ctrl+Shift+K", "Alt+F4", "F5", "Ctrl+W", "Shift+Tab", "PageDown"] {
        let asked = std::thread::spawn(record_shortcut);
        wait_until("the shortcut window", || title_in_front() == "rustydeck");
        press(&keys::parse(keys).unwrap()).unwrap();
        assert_eq!(asked.join().unwrap(), Ok(Some(keys.to_string())));
        wait_until("closing the shortcut window", || title_in_front() != "rustydeck");
    }
    let asked = std::thread::spawn(record_shortcut);
    wait_until("the shortcut window", || title_in_front() == "rustydeck");
    close(unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() });
    assert_eq!(asked.join().unwrap(), Ok(None));
}

fn file_window() {
    let file = std::env::temp_dir().join("rustydeck test file.txt");
    std::fs::write(&file, "").unwrap();
    let file = file.to_string_lossy().into_owned();
    let asked = std::thread::spawn(|| choose_file(false));
    wait_until("the file window", || title_in_front() == "Choose a file for your tile");
    type_text(&file).unwrap();
    press(&keys::parse("Enter").unwrap()).unwrap();
    let chosen = asked.join().unwrap().unwrap().unwrap();
    // Windows may write the same folder in a longer way
    assert_eq!(chosen.rsplit('\\').next(), file.rsplit('\\').next());
    std::fs::remove_file(file).unwrap();

    let asked = std::thread::spawn(|| choose_file(true));
    wait_until("the folder window", || title_in_front() == "Choose a folder for your tile");
    press(&keys::parse("Esc").unwrap()).unwrap();
    assert_eq!(asked.join().unwrap(), Ok(None));
}

fn a_program_from_the_start_menu(own: &str) {
    let all = programs();
    // Small ones that come with Windows. Not every Windows has all of them in its Start menu
    let known =
        |file: &str| all.iter().find(|p| p.file.as_deref().is_some_and(|f| f.eq_ignore_ascii_case(file))).map(|p| (file.to_owned(), p));
    let Some((file, program)) = ["notepad.exe", "charmap.exe", "mspaint.exe"].into_iter().find_map(known) else {
        return println!("SKIPPED: nothing to open among {} programs", all.len());
    };
    println!("opening {program:?}");
    wait_until("closing it", || bring_to_front(&file) == Ok(false));
    let open = Action::Switch { program: file.clone(), open: format!("shell:AppsFolder\\{}", program.id) };
    assert_eq!(open.run(), Ok(()));
    assert_eq!(bring_to_front(&file), Ok(true));
    close(unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() });
    assert_eq!(bring_to_front(own), Ok(false));
}

#[test]
fn programs_have_names_and_pictures() {
    let all = programs();
    // Wine has no Start menu
    let Some(first) = all.first() else { return println!("SKIPPED: no programs") };
    println!("{} programs, the first: {first:?}", all.len());
    assert!(all.iter().all(|p| !p.name.is_empty() && !p.id.is_empty()));
    let pictures: Vec<_> = all.iter().take(20).filter_map(|p| program_picture(&p.id)).collect();
    assert!(!pictures.is_empty());
    for png in &pictures {
        let size = imagesize::blob_size(png).unwrap();
        assert!(size.width >= 32 && size.height >= 32, "{size:?}");
        // Something can be seen, and it isn't one flat square
        let mut reader = png::Decoder::new(std::io::Cursor::new(png)).read_info().unwrap();
        let mut pixels = vec![0; reader.output_buffer_size().unwrap()];
        reader.next_frame(&mut pixels).unwrap();
        let different: std::collections::HashSet<_> = pixels.as_chunks::<4>().0.iter().filter(|p| p[3] > 128).collect();
        assert!(different.len() > 1, "an empty picture");
    }
    println!("{} of the first 20 have a picture", pictures.len());
    assert_eq!(program_picture("Nothing.At.All"), None);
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
    let Some(before) = volume() else { return println!("SKIPPED: no sound device") };
    set_volume(0.35).unwrap();
    set_muted(!before.muted).unwrap();
    let now = volume().unwrap();
    set_volume(before.level).unwrap();
    set_muted(before.muted).unwrap();
    assert_eq!((now.level, now.muted), (0.35, !before.muted));
}
