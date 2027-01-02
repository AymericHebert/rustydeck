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
    window(WS_OVERLAPPEDWINDOW | WS_VISIBLE)
}

fn window(style: WINDOW_STYLE) -> HWND {
    let (give, take) = mpsc::channel();
    std::thread::spawn(move || unsafe {
        let program = GetModuleHandleW(None).unwrap();
        let style = style | WINDOW_STYLE(ES_MULTILINE as u32);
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

    the_program_in_front(&program);
    shortcut_window();
    file_window();
    a_program_from_the_start_menu(&program);
}

fn the_program_in_front(own: &str) {
    let field = text_field();
    assert_eq!(bring_to_front(own), Ok(true));
    assert_eq!(program_in_front().as_deref(), Some(own));
    assert!(open_programs().iter().any(|p| p.file == own), "{:?}", open_programs());
    assert!(running(own).is_some_and(|path| path.is_absolute()));
    assert_eq!(running("nothing-here.exe"), None);
    close(field);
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

#[test]
fn how_busy_the_pc_is() {
    use crate::stats::Gauge::*;
    let wanted = [Cpu, Memory, Gpu, GpuTemperature, GpuMemory, Download, Upload].into();
    let mut meter = Meter::new();
    let start = Instant::now();
    meter.read(&wanted);
    println!("the first look takes {:?}", start.elapsed());
    std::thread::sleep(Duration::from_secs(1));
    let start = Instant::now();
    let found = meter.read(&wanted);
    println!("the second look takes {:?}: {found:?}", start.elapsed());
    let cpu = found[&Cpu].unwrap();
    assert!((0.0..=100.0).contains(&cpu.value));
    let memory = found[&Memory].unwrap();
    assert!(memory.value > 0.1 && memory.value < memory.max.unwrap());
    // GitHub's PCs have no graphics card, and Wine has no counters
    for gauge in [Gpu, GpuTemperature, GpuMemory, Download, Upload] {
        match found[&gauge] {
            None => println!("SKIPPED: this PC doesn't tell {gauge:?}"),
            Some(reading) => assert!(reading.value >= 0.0 && reading.max.is_none_or(|max| reading.value <= max), "{gauge:?}"),
        }
    }
}

/// A music program of its own, as Windows sees it.
mod music {
    use std::sync::{Arc, Mutex};

    use windows::Foundation::{TimeSpan, TypedEventHandler};
    use windows::Media::{
        MediaPlaybackStatus, MediaPlaybackType, SystemMediaTransportControls, SystemMediaTransportControlsTimelineProperties,
    };
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream, RandomAccessStreamReference};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    use windows::Win32::System::WinRT::ISystemMediaTransportControlsInterop;
    use windows::core::{Result, h};

    use super::*;
    use crate::media::Command;

    fn seconds(seconds: i64) -> TimeSpan {
        TimeSpan { duration: seconds * 10_000_000 }
    }

    fn start(window: HWND, cover: &[u8], heard: &Arc<Mutex<Vec<String>>>) -> Result<SystemMediaTransportControls> {
        let interop = windows::core::factory::<SystemMediaTransportControls, ISystemMediaTransportControlsInterop>()?;
        let controls: SystemMediaTransportControls = unsafe { interop.GetForWindow(window) }?;
        controls.SetIsEnabled(true)?;
        controls.SetIsPlayEnabled(true)?;
        controls.SetIsPauseEnabled(true)?;
        controls.SetIsNextEnabled(true)?;
        let hear = heard.clone();
        controls.ButtonPressed(&TypedEventHandler::new(
            move |_, pressed: windows::core::Ref<'_, windows::Media::SystemMediaTransportControlsButtonPressedEventArgs>| {
                hear.lock().unwrap().push(format!("{:?}", pressed.ok()?.Button()?));
                Ok(())
            },
        ))?;
        let hear = heard.clone();
        controls.PlaybackPositionChangeRequested(&TypedEventHandler::new(
            move |_, asked: windows::core::Ref<'_, windows::Media::PlaybackPositionChangeRequestedEventArgs>| {
                hear.lock().unwrap().push(format!("to {}", asked.ok()?.RequestedPlaybackPosition()?.duration / 10_000_000));
                Ok(())
            },
        ))?;
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(cover)?;
        writer.StoreAsync()?.join()?;
        let shown = controls.DisplayUpdater()?;
        shown.SetType(MediaPlaybackType::Music)?;
        shown.MusicProperties()?.SetTitle(h!("Test song é"))?;
        shown.MusicProperties()?.SetArtist(h!("Test artist"))?;
        shown.SetThumbnail(&RandomAccessStreamReference::CreateFromStream(&stream)?)?;
        shown.Update()?;
        controls.SetPlaybackStatus(MediaPlaybackStatus::Playing)?;
        let times = SystemMediaTransportControlsTimelineProperties::new()?;
        times.SetStartTime(seconds(0))?;
        times.SetMinSeekTime(seconds(0))?;
        times.SetPosition(seconds(30))?;
        times.SetMaxSeekTime(seconds(200))?;
        times.SetEndTime(seconds(200))?;
        controls.UpdateTimelineProperties(&times)?;
        Ok(controls)
    }

    #[test]
    fn what_plays_is_read_and_moved() {
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        // Not visible, because another test types at the same time
        let window = window(WS_OVERLAPPEDWINDOW);
        let cover = include_bytes!("../../../assets/icon/web-192.png");
        let heard = Arc::default();
        // Wine has none of this
        let controls = match start(window, cover, &heard) {
            Ok(controls) => controls,
            Err(e) => return println!("SKIPPED: no music in this Windows: {e}"),
        };
        let mut player = Player::new();
        let begin = Instant::now();
        let song = loop {
            match player.song() {
                Some(song) if song.title == "Test song é" && song.length.is_some() => break song,
                other if begin.elapsed() > Duration::from_secs(10) => return println!("SKIPPED: Windows doesn't show the song: {other:?}"),
                _ => std::thread::sleep(Duration::from_millis(100)),
            }
        };
        println!("{song:?}");
        assert_eq!((song.artist.as_str(), song.playing, song.length), ("Test artist", true, Some(200.0)));
        assert!((30.0..45.0).contains(&song.position), "{}", song.position);
        assert!(song.can.toggle && song.can.next && !song.can.previous && song.can.seek);
        assert_eq!(imagesize::blob_size(&player.cover().unwrap()).unwrap().width, 192);

        for (command, expected) in [
            (Command::Pause, "SystemMediaTransportControlsButton(1)"),
            (Command::Next, "SystemMediaTransportControlsButton(6)"),
            (Command::Seek { to: 90.0 }, "to 90"),
        ] {
            assert_eq!(play(command), Ok(()));
            let begin = Instant::now();
            while heard.lock().unwrap().last().map(String::as_str) != Some(expected) {
                assert!(begin.elapsed() < Duration::from_secs(5), "{command:?} gave {:?}", heard.lock().unwrap());
                std::thread::sleep(Duration::from_millis(20));
            }
        }
        controls.SetPlaybackStatus(MediaPlaybackStatus::Paused).unwrap();
        let begin = Instant::now();
        while player.song().is_none_or(|s| s.playing) {
            assert!(begin.elapsed() < Duration::from_secs(5), "it still plays");
            std::thread::sleep(Duration::from_millis(50));
        }
        controls.SetIsEnabled(false).unwrap();
        close(window);
    }
}
