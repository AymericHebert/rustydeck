//! rustymix's pipe.

use std::os::windows::io::AsRawHandle;
use std::path::PathBuf;

use tokio::net::windows::named_pipe::{ClientOptions, NamedPipeClient};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HLOCAL, LocalFree};
use windows::Win32::Security::Authorization::{GetSecurityInfo, SE_KERNEL_OBJECT};
use windows::Win32::Security::{
    EqualSid, GetTokenInformation, IsWellKnownSid, OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID, TOKEN_QUERY, TOKEN_USER,
    TokenUser, WinBuiltinAdministratorsSid,
};
use windows::Win32::System::Pipes::GetNamedPipeServerProcessId;
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::System::Threading::{GetCurrentProcess, GetCurrentProcessId, OpenProcessToken};

use super::programs::path_of_process;

/// Each signed-in user has a rustymix of their own.
pub(super) fn pipe_name() -> String {
    let mut session = 0;
    let _ = unsafe { ProcessIdToSessionId(GetCurrentProcessId(), &mut session) };
    format!(r"\\.\pipe\rustymix-{session}")
}

/// The pipe, if rustymix is open, and where that runs from.
pub async fn rustymix() -> Option<(NamedPipeClient, Option<PathBuf>)> {
    let pipe = ClientOptions::new().open(pipe_name()).ok()?;
    let handle = HANDLE(pipe.as_raw_handle());
    if !is_ours(handle) {
        log::warn!("the program that plays rustymix belongs to another user");
        return None;
    }
    let mut id = 0;
    unsafe { GetNamedPipeServerProcessId(handle, &mut id) }.ok()?;
    Some((pipe, path_of_process(id)))
}

/// Another user of this PC could be faster with a pipe of that name. Only this one, or an administrator, can own one that counts.
fn is_ours(pipe: HANDLE) -> bool {
    unsafe {
        let (mut owner, mut described) = (PSID::default(), PSECURITY_DESCRIPTOR::default());
        let found =
            GetSecurityInfo(pipe, SE_KERNEL_OBJECT, OWNER_SECURITY_INFORMATION, Some(&mut owner), None, None, None, Some(&mut described));
        if found.is_err() {
            return false;
        }
        let ours = IsWellKnownSid(owner, WinBuiltinAdministratorsSid).as_bool() || is_me(owner);
        LocalFree(Some(HLOCAL(described.0)));
        ours
    }
}

fn is_me(who: PSID) -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        // The user, with its number behind it
        let (mut user, mut length) = ([0u64; 32], 0);
        let read = GetTokenInformation(token, TokenUser, Some(user.as_mut_ptr().cast()), size_of_val(&user) as u32, &mut length);
        let _ = CloseHandle(token);
        read.is_ok() && EqualSid((*user.as_ptr().cast::<TOKEN_USER>()).User.Sid, who).is_ok()
    }
}

#[cfg(test)]
mod tests {
    use tokio::net::windows::named_pipe::ServerOptions;

    use super::*;

    #[tokio::test]
    async fn rustymix_is_found_with_its_place() {
        assert!(rustymix().await.is_none(), "it is closed");
        let server = ServerOptions::new().first_pipe_instance(true).create(pipe_name()).unwrap();
        let (_pipe, program) = rustymix().await.expect("its pipe is there");
        server.connect().await.unwrap();
        assert_eq!(program.unwrap().file_name(), std::env::current_exe().unwrap().file_name());
    }
}
