//! Questions on the PC's own screen, for what only the PC can know: a shortcut, and where a file is.

use std::time::{Duration, Instant};

use windows::Win32::Foundation::{ERROR_CANCELLED, HWND, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS, CreateFontW, DEFAULT_CHARSET, DeleteObject, FF_DONTCARE, FW_NORMAL, OUT_DEFAULT_PRECIS,
};
use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance};
use windows::Win32::UI::HiDpi::GetDpiForSystem;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, MAPVK_VK_TO_CHAR, MapVirtualKeyW, SetFocus};
use windows::Win32::UI::Shell::{
    FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, GetClientRect, GetSystemMetrics, IsWindow, MSG, MWMO_INPUTAVAILABLE,
    MsgWaitForMultipleObjectsEx, PM_REMOVE, PeekMessageW, QS_ALLINPUT, SM_CXSCREEN, SM_CYSCREEN, SendMessageW, SetForegroundWindow,
    WINDOW_EX_STYLE, WINDOW_STYLE, WM_KEYDOWN, WM_KEYUP, WM_SETFONT, WM_SYSKEYDOWN, WM_SYSKEYUP, WS_CAPTION, WS_CHILD, WS_EX_TOPMOST,
    WS_SYSMENU, WS_VISIBLE,
};
use windows::core::{HSTRING, w};

use super::input::claim_the_front;
use super::start_menu::{Com, text};
use crate::actions::{Failure, explained};
use crate::keys;

const WAITS: Duration = Duration::from_secs(30);
const PRINT_SCREEN: u16 = 0x2C;
/// SS_CENTER: text in the middle
const CENTRED: u32 = 1;

/// Shows a small window, and gives the first shortcut that is pressed in it. `None` if the owner closes it, or nothing comes.
///
/// This is an ordinary window, which gets keys only while it is in front. A hook could catch the Windows key too, but it would see
/// everything that is typed anywhere.
pub fn record_shortcut() -> Result<Option<String>, Failure> {
    let scale = |points: i32| points * unsafe { GetDpiForSystem() } as i32 / 96;
    unsafe {
        let (width, height) = (scale(520), scale(190));
        let (x, y) = ((GetSystemMetrics(SM_CXSCREEN) - width) / 2, (GetSystemMetrics(SM_CYSCREEN) - height) / 3);
        let style = WS_CAPTION | WS_SYSMENU | WS_VISIBLE;
        // “STATIC” is Windows' own class for a window that only shows something
        let made = CreateWindowExW(WS_EX_TOPMOST, w!("STATIC"), w!("rustydeck"), style, x, y, width, height, None, None, None, None);
        let window = made.or_else(|e| explained("No window came", format!("The PC could not show its window: {}", e.message())))?;
        let mut inner = RECT::default();
        let _ = GetClientRect(window, &mut inner);
        let words = w!("Press the shortcut for your tile now.\n\nThis window closes by itself.");
        let style = WS_CHILD | WS_VISIBLE | WINDOW_STYLE(CENTRED);
        let (top, wide, high) = (scale(28), inner.right, inner.bottom - scale(28));
        let label = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), words, style, 0, top, wide, high, Some(window), None, None, None);
        let font = CreateFontW(
            -scale(20),
            0,
            0,
            0,
            FW_NORMAL.0 as i32,
            0,
            0,
            0,
            DEFAULT_CHARSET,
            OUT_DEFAULT_PRECIS,
            CLIP_DEFAULT_PRECIS,
            CLEARTYPE_QUALITY,
            FF_DONTCARE.0.into(),
            w!("Segoe UI"),
        );
        if let Ok(label) = label {
            SendMessageW(label, WM_SETFONT, Some(WPARAM(font.0 as usize)), None);
        }
        claim_the_front();
        let _ = SetForegroundWindow(window);
        let _ = SetFocus(Some(window));

        let pressed = wait_for_keys(window);
        if IsWindow(Some(window)).as_bool() {
            let _ = DestroyWindow(window);
        }
        let _ = DeleteObject(font.into());
        Ok(pressed)
    }
}

fn wait_for_keys(window: HWND) -> Option<String> {
    let start = Instant::now();
    let mut message = MSG::default();
    while start.elapsed() < WAITS && unsafe { IsWindow(Some(window)) }.as_bool() {
        unsafe { MsgWaitForMultipleObjectsEx(None, 200, QS_ALLINPUT, MWMO_INPUTAVAILABLE) };
        while unsafe { PeekMessageW(&mut message, None, 0, 0, PM_REMOVE) }.as_bool() {
            let code = message.wParam.0 as u16;
            let down = matches!(message.message, WM_KEYDOWN | WM_SYSKEYDOWN);
            // Windows tells only when this one is let go
            let print = matches!(message.message, WM_KEYUP | WM_SYSKEYUP) && code == PRINT_SCREEN;
            if (down || print)
                && let Some(shortcut) = shortcut(code)
            {
                return Some(shortcut);
            }
            // Keys go no further, so that Alt+F4 is a shortcut here and doesn't close the window
            if !down {
                unsafe { DispatchMessageW(&message) };
            }
        }
    }
    None
}

/// This key with the modifiers that are held down. `None` for a modifier alone, because more is coming.
fn shortcut(code: u16) -> Option<String> {
    const MODIFIERS: [(&str, &[i32]); 4] = [("Ctrl", &[0x11]), ("Shift", &[0x10]), ("Alt", &[0x12]), ("Win", &[0x5B, 0x5C])];
    if matches!(code, 0x10..=0x12 | 0x5B | 0x5C | 0xA0..=0xA5) {
        return None;
    }
    let held = MODIFIERS.iter().filter(|(_, codes)| codes.iter().any(|c| unsafe { GetKeyState(*c) } < 0)).map(|(name, _)| name.to_string());
    let name = keys::name_of(code).or_else(|| {
        // The highest bit marks an accent that waits for its letter
        let letter = char::from_u32(unsafe { MapVirtualKeyW(code.into(), MAPVK_VK_TO_CHAR) } & 0xFFFF)?;
        Some(if letter == '+' { "Plus".into() } else { letter.to_string() })
    })?;
    let all = held.chain([name]).collect::<Vec<_>>().join("+");
    keys::parse(&all).is_ok().then_some(all)
}

/// Windows' own window for choosing a file or folder. `None` if the owner cancels.
pub fn choose_file(folder: bool) -> Result<Option<String>, Failure> {
    let _com = Com::start();
    claim_the_front();
    let choose = || unsafe {
        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL)?;
        let kind = if folder { FOS_PICKFOLDERS } else { FOS_FILEMUSTEXIST };
        dialog.SetOptions(dialog.GetOptions()? | FOS_FORCEFILESYSTEM | kind)?;
        dialog.SetTitle(&HSTRING::from(if folder { "Choose a folder for your tile" } else { "Choose a file for your tile" }))?;
        dialog.Show(None)?;
        Ok(text(dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?))
    };
    let chosen: windows::core::Result<String> = choose();
    match chosen {
        Ok(path) => Ok(Some(path)),
        Err(e) if e.code() == ERROR_CANCELLED.to_hresult() => Ok(None),
        Err(e) => explained("No window came", format!("The PC could not show its window: {}", e.message())),
    }
}
