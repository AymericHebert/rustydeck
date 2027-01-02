//! What only Windows has. Here: the tray icon, opening the browser, message boxes and the network type.

mod ask;
mod discord;
mod input;
mod media;
mod power;
mod programs;
mod rustymix;
mod sound;
mod start_menu;
mod stats;

pub use ask::{choose_file, record_shortcut};
pub use discord::{discord, seal, unseal};
pub use input::{press, type_text};
pub use media::{Player, play};
pub use power::{lock, locked, shut_down, sleep};
pub use programs::{bring_to_front, handles, open_programs, open_target, program_in_front, running, without_a_window};
pub use rustymix::rustymix;
pub use sound::{set_muted, set_volume, volume};
pub use start_menu::{program_picture, programs};
pub use stats::Meter;

use tray_icon::menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use windows::Win32::Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE};
use windows::Win32::Networking::NetworkListManager::{
    INetworkListManager, NLM_ENUM_NETWORK_CONNECTED, NLM_NETWORK_CATEGORY_PUBLIC, NetworkListManager,
};
use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx};
use windows::Win32::System::Threading::CreateMutexW;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetMessageW, MB_ICONWARNING, MB_OK, MSG, MessageBoxW, PostQuitMessage, SW_SHOWNORMAL, SetTimer, TranslateMessage,
    WM_TIMER,
};
use windows::core::{HSTRING, PCWSTR, w};

/// The numbers of the icons in `rustydeck.rc`
const ON_DARK: u16 = 2;
const ON_LIGHT: u16 = 3;
/// How often to look whether the taskbar changed between light and dark
const LOOK_EVERY_MS: u32 = 2000;

/// Held while rustydeck runs, so that opening it twice doesn't start it twice.
pub struct OnlyOne(HANDLE);

impl Drop for OnlyOne {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

pub fn only_one() -> Option<OnlyOne> {
    // Tests run beside a real rustydeck
    let name = HSTRING::from(format!("Local\\rustydeck{}", std::env::var("RUSTYDECK_PORT").unwrap_or_default()));
    unsafe {
        let handle = CreateMutexW(None, false, &name).ok()?;
        let taken = GetLastError() == ERROR_ALREADY_EXISTS;
        let held = OnlyOne(handle);
        (!taken).then_some(held)
    }
}

pub fn open(page: &str) {
    let done = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(page), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    // ShellExecute returns a number above 32 when it worked
    if done.0 as isize <= 32 {
        log::error!("opening the browser failed: {}", done.0 as isize);
    }
}

pub fn complain(text: &str) {
    unsafe { MessageBoxW(None, &HSTRING::from(text), w!("rustydeck"), MB_OK | MB_ICONWARNING) };
}

/// The connected networks that Windows treats as public. Its firewall keeps the iPad out there.
pub fn public_networks() -> Vec<String> {
    let find = || -> windows::core::Result<Vec<String>> {
        unsafe {
            // Already started on this thread is fine too
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let manager: INetworkListManager = CoCreateInstance(&NetworkListManager, None, CLSCTX_ALL)?;
            let networks = manager.GetNetworks(NLM_ENUM_NETWORK_CONNECTED)?;
            let mut names = Vec::new();
            loop {
                let mut one = [None];
                networks.Next(&mut one, None)?;
                let [Some(network)] = one else { break };
                if network.GetCategory()? == NLM_NETWORK_CATEGORY_PUBLIC {
                    names.push(String::from_utf16_lossy(&network.GetName()?));
                }
            }
            Ok(names)
        }
    };
    find().unwrap_or_else(|e| {
        log::warn!("reading the network types: {e}");
        Vec::new()
    })
}

/// Shows the tray icon until the owner picks Quit.
pub fn run(page: &str) {
    let open_item = MenuItem::new("Open", true, None);
    let qr_item = MenuItem::new("Show QR code", true, None);
    let quit_item = MenuItem::new("Quit", true, None);
    let menu = Menu::new();
    let filled = menu.append_items(&[&open_item, &qr_item, &PredefinedMenuItem::separator(), &quit_item]);

    let mut light = light_taskbar();
    let built = filled.map_err(|e| e.to_string()).and_then(|()| {
        let builder = TrayIconBuilder::new().with_tooltip("rustydeck").with_menu(Box::new(menu)).with_menu_on_left_click(false);
        builder.with_icon(icon(light)?).build().map_err(|e| e.to_string())
    });
    let tray: TrayIcon = match built {
        Ok(tray) => tray,
        Err(e) => {
            log::error!("the tray icon: {e}");
            complain("rustydeck could not show its icon by the clock, so it closes.");
            return;
        }
    };
    log::info!("the tray icon is there");

    unsafe { SetTimer(None, 0, LOOK_EVERY_MS, None) };
    let mut message = MSG::default();
    // 0 is the quit message and -1 an error
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        unsafe {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);
        }
        if message.message == WM_TIMER && light != light_taskbar() {
            light = !light;
            if let Ok(icon) = icon(light) {
                let _ = tray.set_icon(Some(icon));
            }
        }
        while let Ok(event) = MenuEvent::receiver().try_recv() {
            if event.id == *open_item.id() {
                open(page);
            } else if event.id == *qr_item.id() {
                open(&format!("{page}#qr"));
            } else if event.id == *quit_item.id() {
                unsafe { PostQuitMessage(0) };
            }
        }
        while let Ok(event) = TrayIconEvent::receiver().try_recv() {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open(page);
            }
        }
    }
}

fn icon(light: bool) -> Result<Icon, String> {
    Icon::from_resource(if light { ON_LIGHT } else { ON_DARK }, None).map_err(|e| e.to_string())
}

fn light_taskbar() -> bool {
    windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|key| key.get_u32("SystemUsesLightTheme"))
        .is_ok_and(|v| v == 1)
}

#[cfg(test)]
mod tests;
