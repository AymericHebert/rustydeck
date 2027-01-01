//! The PC's volume: the one of the standard sound device.

use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender};
use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx};
use windows::core::Result;

use crate::actions::{Done, Volume, no_sound};

/// Looks up the device each time, because the owner may plug in another one.
fn with<T>(work: impl FnOnce(&IAudioEndpointVolume) -> Result<T>) -> Result<T> {
    unsafe {
        // Already started on this thread is fine too
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let volume: IAudioEndpointVolume = all.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)?;
        work(&volume)
    }
}

pub fn volume() -> Option<Volume> {
    with(|v| unsafe {
        // Whole percents, as Windows shows them
        let level = (v.GetMasterVolumeLevelScalar()? * 100.0).round() / 100.0;
        Ok(Volume { level, muted: v.GetMute()?.as_bool() })
    })
    .ok()
}

pub fn set_volume(level: f32) -> Done {
    with(|v| unsafe { v.SetMasterVolumeLevelScalar(level, std::ptr::null()) }).map_err(|_| no_sound())
}

pub fn set_muted(muted: bool) -> Done {
    with(|v| unsafe { v.SetMute(muted, std::ptr::null()) }).map_err(|_| no_sound())
}
