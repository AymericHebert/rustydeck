//! Opening things, and finding the windows of programs.

use std::path::Path;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{
    CloseHandle, ERROR_ACCESS_DENIED, ERROR_CANCELLED, ERROR_FILE_NOT_FOUND, ERROR_NO_ASSOCIATION, ERROR_PATH_NOT_FOUND, HANDLE, HWND,
    LPARAM,
};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Security::{GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation};
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx, CoUninitialize};
use windows::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};
use windows::Win32::UI::Shell::{SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, ShellExecuteExW};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GW_OWNER, GWL_EXSTYLE, GetForegroundWindow, GetWindow, GetWindowLongW, GetWindowTextLengthW, GetWindowThreadProcessId,
    IsIconic, IsWindowVisible, SW_RESTORE, SW_SHOWNORMAL, SetForegroundWindow, ShowWindow, WS_EX_TOOLWINDOW,
};
use windows::core::{BOOL, HSTRING, PCWSTR, PWSTR, w};

use super::input::claim_the_front;
use crate::actions::{Done, Failure, explained, failed};

/// Whether an installed program opens addresses such as `steam:`.
pub fn handles(scheme: &str) -> bool {
    windows_registry::CLASSES_ROOT.open(scheme).is_ok_and(|key| key.get_string("URL Protocol").is_ok())
}

pub fn open_target(target: &str, arguments: &str) -> Done {
    // So that the new window comes to the front, and not behind the others
    claim_the_front();
    let path = Path::new(target);
    let folder = if path.is_absolute() && path.is_file() { path.parent().map(Path::to_path_buf) } else { dirs::home_dir() };
    let (file, parameters) = (HSTRING::from(target), HSTRING::from(arguments));
    let folder = HSTRING::from(folder.unwrap_or_default().as_path());
    let text = |t: &HSTRING| if t.is_empty() { PCWSTR::null() } else { PCWSTR(t.as_ptr()) };
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        // No message boxes on the PC: the iPad shows what went wrong
        fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
        lpVerb: w!("open"),
        lpFile: text(&file),
        lpParameters: text(&parameters),
        lpDirectory: text(&folder),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    let opened = unsafe {
        let ready = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let opened = ShellExecuteExW(&mut info);
        if ready.is_ok() {
            CoUninitialize();
        }
        opened
    };
    let Err(e) = opened else { return Ok(()) };
    let is = |known: windows::Win32::Foundation::WIN32_ERROR| e.code() == known.to_hresult();
    if is(ERROR_FILE_NOT_FOUND) || is(ERROR_PATH_NOT_FOUND) {
        failed("Not found on the PC")
    } else if is(ERROR_CANCELLED) {
        failed("Cancelled on the PC")
    } else if is(ERROR_ACCESS_DENIED) {
        failed("Windows refused it")
    } else if is(ERROR_NO_ASSOCIATION) {
        failed("No program opens this")
    } else {
        explained("Could not open it", e.message())
    }
}

/// Brings the program's last used window to the front. `false` if it has none.
pub fn bring_to_front(program: &str) -> Result<bool, Failure> {
    let Some(window) = windows().into_iter().find(|w| program_of(*w).is_some_and(|name| name.eq_ignore_ascii_case(program))) else {
        return Ok(false);
    };
    let start = Instant::now();
    unsafe {
        if IsIconic(window).as_bool() {
            let _ = ShowWindow(window, SW_RESTORE);
        }
        while start.elapsed() < Duration::from_secs(1) {
            if GetForegroundWindow() == window {
                return Ok(true);
            }
            claim_the_front();
            let _ = SetForegroundWindow(window);
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    explained("Stayed behind", format!("Windows kept “{program}” behind the other windows."))
}

/// The windows that Alt+Tab would show, the last used first.
fn windows() -> Vec<HWND> {
    unsafe extern "system" fn add(window: HWND, list: LPARAM) -> BOOL {
        let list = unsafe { &mut *(list.0 as *mut Vec<HWND>) };
        if is_real(window) {
            list.push(window);
        }
        true.into()
    }
    let mut list = Vec::new();
    if let Err(e) = unsafe { EnumWindows(Some(add), LPARAM(&raw mut list as isize)) } {
        log::warn!("listing the windows: {e}");
    }
    list
}

fn is_real(window: HWND) -> bool {
    unsafe {
        let mut hidden = 0u32;
        // Store apps in the background are “visible”, but cloaked
        let _ = DwmGetWindowAttribute(window, DWMWA_CLOAKED, (&raw mut hidden).cast(), size_of::<u32>() as u32);
        IsWindowVisible(window).as_bool()
            && hidden == 0
            && GetWindowTextLengthW(window) > 0
            && GetWindow(window, GW_OWNER).is_err()
            && GetWindowLongW(window, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 == 0
    }
}

struct Handle(HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

fn process_of(window: HWND) -> Option<Handle> {
    let mut id = 0;
    unsafe {
        GetWindowThreadProcessId(window, Some(&mut id));
        OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id).ok().map(Handle)
    }
}

/// The program's file name, such as `notepad.exe`.
fn program_of(window: HWND) -> Option<String> {
    let process = process_of(window)?;
    let mut path = [0u16; 1024];
    let mut length = path.len() as u32;
    unsafe { QueryFullProcessImageNameW(process.0, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut length) }.ok()?;
    let path = String::from_utf16_lossy(&path[..length as usize]);
    path.rsplit('\\').next().map(str::to_owned)
}

/// The program in front, if it runs as administrator and rustydeck doesn't.
pub fn administrator_in_front() -> Option<String> {
    let window = unsafe { GetForegroundWindow() };
    if window.is_invalid() || is_elevated(unsafe { GetCurrentProcess() }) == Some(true) {
        return None;
    }
    let process = process_of(window)?;
    // Windows doesn't let a normal program look at some administrator ones at all
    let blocked = is_elevated(process.0).unwrap_or(true);
    blocked.then(|| program_of(window).unwrap_or_else(|| "The program in front".into()))
}

/// `None` if Windows doesn't say.
fn is_elevated(process: HANDLE) -> Option<bool> {
    let mut token = HANDLE::default();
    let mut elevation = TOKEN_ELEVATION::default();
    let mut length = 0;
    unsafe {
        OpenProcessToken(process, TOKEN_QUERY, &mut token).ok()?;
        let token = Handle(token);
        let size = size_of::<TOKEN_ELEVATION>() as u32;
        GetTokenInformation(token.0, TokenElevation, Some((&raw mut elevation).cast()), size, &mut length).ok()?;
    }
    Some(elevation.TokenIsElevated != 0)
}
