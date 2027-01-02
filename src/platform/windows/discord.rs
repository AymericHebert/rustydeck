//! Discord's pipe, and locking its keys.

use tokio::net::windows::named_pipe::{ClientOptions, NamedPipeClient};
use windows::Win32::Foundation::{HLOCAL, LocalFree};
use windows::Win32::Security::Cryptography::{CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData};
use windows::core::PCWSTR;

/// Discord takes the first number that is free.
pub async fn discord() -> Option<NamedPipeClient> {
    (0..10).find_map(|n| ClientOptions::new().open(format!(r"\\?\pipe\discord-ipc-{n}")).ok())
}

/// Only the same Windows account on the same PC can open it again.
pub fn seal(open: &[u8]) -> Option<Vec<u8>> {
    convert(open, |from, to| unsafe { CryptProtectData(from, PCWSTR::null(), None, None, None, CRYPTPROTECT_UI_FORBIDDEN, to) })
}

pub fn unseal(sealed: &[u8]) -> Option<Vec<u8>> {
    convert(sealed, |from, to| unsafe { CryptUnprotectData(from, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, to) })
}

fn convert(
    from: &[u8],
    with: impl FnOnce(*const CRYPT_INTEGER_BLOB, *mut CRYPT_INTEGER_BLOB) -> windows::core::Result<()>,
) -> Option<Vec<u8>> {
    let given = CRYPT_INTEGER_BLOB { cbData: from.len().try_into().ok()?, pbData: from.as_ptr().cast_mut() };
    let mut made = CRYPT_INTEGER_BLOB::default();
    with(&given, &mut made).inspect_err(|e| log::warn!("Windows could not convert the keys: {e}")).ok()?;
    unsafe {
        let bytes = std::slice::from_raw_parts(made.pbData, made.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(made.pbData.cast())));
        Some(bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_locked_can_be_opened_again() {
        let locked = seal(b"a key").unwrap();
        assert!(!locked.windows(5).any(|w| w == b"a key"));
        assert_eq!(unseal(&locked).unwrap(), b"a key");
        assert_eq!(unseal(b"something else"), None);
    }
}
