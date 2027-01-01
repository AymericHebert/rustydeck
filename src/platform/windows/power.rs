//! Locking, sleeping and turning off.

use std::os::windows::process::CommandExt;
use std::process::Command;
use std::time::Duration;

use windows::Win32::Foundation::{CloseHandle, GetLastError, HANDLE, LUID, SetLastError, WIN32_ERROR};
use windows::Win32::Security::{
    AdjustTokenPrivileges, LUID_AND_ATTRIBUTES, LookupPrivilegeValueW, SE_PRIVILEGE_ENABLED, SE_SHUTDOWN_NAME, TOKEN_ADJUST_PRIVILEGES,
    TOKEN_PRIVILEGES, TOKEN_QUERY,
};
use windows::Win32::System::Power::SetSuspendState;
use windows::Win32::System::RemoteDesktop::{
    WTS_CURRENT_SESSION, WTS_SESSIONSTATE_LOCK, WTSFreeMemory, WTSINFOEXW, WTSQuerySessionInformationW, WTSSessionInfoEx,
};
use windows::Win32::System::Shutdown::LockWorkStation;
use windows::Win32::System::StationsAndDesktops::{CloseDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_READOBJECTS, OpenInputDesktop};
use windows::Win32::System::Threading::{CREATE_NO_WINDOW, GetCurrentProcess, OpenProcessToken};
use windows::core::PWSTR;

use crate::actions::{Done, explained, failed};

/// Why nothing may be opened or typed just now.
pub fn locked() -> Option<&'static str> {
    if session_locked() {
        return Some("The PC is locked");
    }
    // The sign-in screen and the question for administrator rights have a desktop of their own, closed to other programs
    match unsafe { OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) } {
        Ok(desktop) => {
            let _ = unsafe { CloseDesktop(desktop) };
            None
        }
        Err(_) => Some("Windows is waiting for you at the PC"),
    }
}

fn session_locked() -> bool {
    let mut buffer = PWSTR::null();
    let mut length = 0;
    unsafe {
        if WTSQuerySessionInformationW(None, WTS_CURRENT_SESSION, WTSSessionInfoEx, &mut buffer, &mut length).is_err() {
            return false;
        }
        let info = buffer.0.cast::<WTSINFOEXW>();
        let known = length as usize >= size_of::<WTSINFOEXW>() && (*info).Level == 1;
        let locked = known && (*info).Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_LOCK as i32;
        WTSFreeMemory(buffer.0.cast());
        locked
    }
}

pub fn lock() -> Done {
    unsafe { LockWorkStation() }.or_else(|e| explained("Could not lock", e.message()))
}

/// Answers first and sleeps a moment later, so that the iPad still hears that it worked.
pub fn sleep() -> Done {
    if !may_turn_off() {
        return failed("Windows refused it");
    }
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_millis(700));
        // Comes back when the PC wakes up
        if unsafe { SetSuspendState(0, 0, 0) } == 0 {
            log::error!("sleep: {:?}", unsafe { GetLastError() });
        }
    });
    Ok(())
}

/// Uses Windows' own program. Without a delay it doesn't force programs to close, so unsaved work can still stop it.
pub fn shut_down(restart: bool) -> Done {
    let windows = std::env::var("SystemRoot").unwrap_or(r"C:\Windows".into());
    let mut command = Command::new(format!(r"{windows}\System32\shutdown.exe"));
    command.args([if restart { "/r" } else { "/s" }, "/t", "0"]).creation_flags(CREATE_NO_WINDOW.0);
    match command.status() {
        Ok(status) if status.success() => Ok(()),
        _ => failed("Windows refused it"),
    }
}

/// Every program has the right to put the PC to sleep, but it is switched off until asked for.
fn may_turn_off() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut luid = LUID::default();
        let found = LookupPrivilegeValueW(None, SE_SHUTDOWN_NAME, &mut luid);
        let wanted =
            TOKEN_PRIVILEGES { PrivilegeCount: 1, Privileges: [LUID_AND_ATTRIBUTES { Luid: luid, Attributes: SE_PRIVILEGE_ENABLED }] };
        // This call also “works” when it did nothing, and only the last error tells
        SetLastError(WIN32_ERROR(0));
        let done = found.and_then(|()| AdjustTokenPrivileges(token, false, Some(&wanted), 0, None, None)).is_ok() && GetLastError().is_ok();
        let _ = CloseHandle(token);
        done
    }
}
