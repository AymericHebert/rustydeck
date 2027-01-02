//! How busy the PC is, from the same places as Task Manager. Only the temperature of an NVIDIA card comes from its own driver.

use std::collections::{BTreeSet, HashMap};
use std::ffi::{c_int, c_uint, c_void};
use std::time::Instant;

use windows::Win32::Foundation::{FILETIME, HMODULE};
use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE, IDXGIFactory1};
use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW};
use windows::Win32::System::Performance::{
    PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY, PDH_MORE_DATA, PdhAddEnglishCounterW, PdhCloseQuery,
    PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW,
};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::GetSystemTimes;
use windows::core::{PCSTR, PCWSTR, s, w};

use crate::stats::{Gauge, Reading, Readings};

pub struct Meter {
    processor: Option<Times>,
    network: Option<(Instant, u64, u64)>,
    card: Option<Card>,
    load: Option<Counter>,
    memory: Option<Counter>,
    nvidia: Option<Nvidia>,
}

impl Meter {
    pub fn new() -> Meter {
        let card = Card::find();
        let counter = |path| card.as_ref().and_then(|_| Counter::new(path));
        Meter {
            processor: None,
            network: None,
            load: counter(w!(r"\GPU Engine(*)\Utilization Percentage")),
            memory: counter(w!(r"\GPU Adapter Memory(*)\Dedicated Usage")),
            card,
            nvidia: None,
        }
    }

    /// Some need two looks before they give a number.
    pub fn read(&mut self, wanted: &BTreeSet<Gauge>) -> Readings {
        let any = |gauges: &[Gauge]| gauges.iter().any(|g| wanted.contains(g));
        let mut found = Readings::new();
        if any(&[Gauge::Cpu]) {
            found.insert(Gauge::Cpu, self.processor().map(Reading::from));
        }
        if any(&[Gauge::Memory]) {
            found.insert(Gauge::Memory, memory());
        }
        if any(&[Gauge::Download, Gauge::Upload]) {
            let speeds = self.network();
            found.insert(Gauge::Download, speeds.map(|s| s.0.into()));
            found.insert(Gauge::Upload, speeds.map(|s| s.1.into()));
        }
        if any(&[Gauge::Gpu]) {
            found.insert(Gauge::Gpu, self.card_load().map(Reading::from));
        }
        if any(&[Gauge::GpuMemory]) {
            found.insert(Gauge::GpuMemory, self.card_memory());
        }
        if any(&[Gauge::GpuTemperature]) {
            if self.nvidia.is_none() && self.card.as_ref().is_some_and(|c| c.nvidia) {
                self.nvidia = Nvidia::new();
            }
            found.insert(Gauge::GpuTemperature, self.nvidia.as_ref().and_then(Nvidia::degrees).map(Reading::from));
        }
        found.retain(|gauge, _| wanted.contains(gauge));
        found
    }

    fn processor(&mut self) -> Option<f64> {
        let now = Times::now()?;
        let before = self.processor.replace(now)?;
        let all = now.all.checked_sub(before.all).filter(|all| *all > 0)?;
        let idle = now.idle.saturating_sub(before.idle).min(all);
        Some((all - idle) as f64 / all as f64 * 100.0)
    }

    /// Download and upload, in megabits per second.
    fn network(&mut self) -> Option<(f64, f64)> {
        let (down, up) = bytes_moved()?;
        let now = Instant::now();
        let (then, down_before, up_before) = self.network.replace((now, down, up))?;
        let seconds = now.duration_since(then).as_secs_f64();
        // An adapter that was pulled out takes its count with it
        let speed = |now: u64, before: u64| now.saturating_sub(before) as f64 * 8.0 / 1e6 / seconds;
        (seconds > 0.0).then(|| (speed(down, down_before), speed(up, up_before)))
    }

    /// The busiest part of the graphics card, as in Task Manager.
    fn card_load(&mut self) -> Option<f64> {
        let card = self.card.as_ref()?;
        let mut engines = HashMap::<String, f64>::new();
        for (name, value) in self.load.as_mut()?.read()? {
            // pid_4532_luid_0x00000000_0x0000D1B6_phys_0_eng_3_engtype_3D: one for each program that uses this engine
            if let Some((_, engine)) = name.split_once("_luid_").filter(|(_, rest)| rest.starts_with(&card.luid)) {
                *engines.entry(engine.to_owned()).or_default() += value;
            }
        }
        let busiest = engines.into_values().fold(0.0, f64::max);
        Some(busiest.min(100.0))
    }

    fn card_memory(&mut self) -> Option<Reading> {
        let card = self.card.as_ref()?;
        let all = self.memory.as_mut()?.read()?;
        let used: Vec<f64> = all
            .into_iter()
            .filter(|(name, _)| name.strip_prefix("luid_").is_some_and(|n| n.starts_with(&card.luid)))
            .map(|(_, v)| v)
            .collect();
        (!used.is_empty()).then(|| Reading::memory(used.iter().sum::<f64>() as u64, card.memory))
    }
}

#[derive(Clone, Copy)]
struct Times {
    idle: u64,
    all: u64,
}

impl Times {
    fn now() -> Option<Times> {
        let (mut idle, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
        unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)) }.ok()?;
        let whole = |t: FILETIME| u64::from(t.dwHighDateTime) << 32 | u64::from(t.dwLowDateTime);
        // Windows counts the idle time as kernel time
        Some(Times { idle: whole(idle), all: whole(kernel) + whole(user) })
    }
}

fn memory() -> Option<Reading> {
    let mut now = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    unsafe { GlobalMemoryStatusEx(&mut now) }.ok()?;
    Some(Reading::memory(now.ullTotalPhys.saturating_sub(now.ullAvailPhys), now.ullTotalPhys))
}

/// Received and sent since the PC started. Only real adapters: a VPN sends everything through one of those too.
fn bytes_moved() -> Option<(u64, u64)> {
    let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    unsafe {
        GetIfTable2(&mut table).ok().ok()?;
        let rows = std::slice::from_raw_parts(
            (&raw const (*table).Table).cast::<windows::Win32::NetworkManagement::IpHelper::MIB_IF_ROW2>(),
            (*table).NumEntries as usize,
        );
        let real = rows.iter().filter(|r| r.InterfaceAndOperStatusFlags._bitfield & 1 != 0 && r.OperStatus == IfOperStatusUp);
        let sum = real.fold((0u64, 0u64), |(down, up), r| (down.wrapping_add(r.InOctets), up.wrapping_add(r.OutOctets)));
        FreeMibTable(table.cast());
        Some(sum)
    }
}

/// The graphics card with the most memory of its own, which is the one for games.
struct Card {
    /// How Windows writes it in the names of its counters
    luid: String,
    memory: u64,
    nvidia: bool,
}

impl Card {
    fn find() -> Option<Card> {
        const NVIDIA: u32 = 0x10DE;
        let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.ok()?;
        let all = (0..).map_while(|n| unsafe { factory.EnumAdapters1(n) }.ok()).filter_map(|a| unsafe { a.GetDesc1() }.ok());
        let real = all.filter(|a| a.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 == 0);
        let best = real.max_by_key(|a| a.DedicatedVideoMemory)?;
        Some(Card {
            luid: format!("0x{:08X}_0x{:08X}_", best.AdapterLuid.HighPart, best.AdapterLuid.LowPart),
            memory: best.DedicatedVideoMemory as u64,
            nvidia: best.VendorId == NVIDIA,
        })
    }
}

/// One of Windows' own counters, with a value for each program or card.
struct Counter {
    query: PDH_HQUERY,
    counter: PDH_HCOUNTER,
    buffer: Vec<PDH_FMT_COUNTERVALUE_ITEM_W>,
}

impl Counter {
    fn new(path: PCWSTR) -> Option<Counter> {
        let mut new = Counter { query: PDH_HQUERY::default(), counter: PDH_HCOUNTER::default(), buffer: Vec::new() };
        unsafe {
            if PdhOpenQueryW(PCWSTR::null(), 0, &mut new.query) != 0 {
                return None;
            }
            (PdhAddEnglishCounterW(new.query, path, 0, &mut new.counter) == 0).then_some(new)
        }
    }

    fn read(&mut self) -> Option<Vec<(String, f64)>> {
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return None;
            }
            // Programs come and go between asking for the size and asking for the values
            for _ in 0..4 {
                let (mut bytes, mut count) = ((self.buffer.len() * size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>()) as u32, 0);
                let place = (bytes > 0).then_some(self.buffer.as_mut_ptr());
                match PdhGetFormattedCounterArrayW(self.counter, PDH_FMT_DOUBLE, &mut bytes, &mut count, place) {
                    // The names stand behind the values, in the same buffer
                    0 => {
                        let found = self.buffer.iter().take(count as usize).filter(|item| item.FmtValue.CStatus <= 1);
                        let read = |item: &PDH_FMT_COUNTERVALUE_ITEM_W| {
                            (item.szName.to_string().unwrap_or_default(), item.FmtValue.Anonymous.doubleValue)
                        };
                        return Some(found.map(read).collect());
                    }
                    PDH_MORE_DATA => {
                        let items = (bytes as usize).div_ceil(size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>());
                        self.buffer.resize(items + 32, PDH_FMT_COUNTERVALUE_ITEM_W::default());
                    }
                    // The first look at something that is a difference between two
                    _ => return None,
                }
            }
        }
        None
    }
}

impl Drop for Counter {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.query) };
    }
}

/// NVIDIA's own library for its cards (NVML), which its driver installs.
struct Nvidia {
    device: *mut c_void,
    temperature: unsafe extern "C" fn(*mut c_void, c_int, *mut c_uint) -> c_int,
}

impl Nvidia {
    fn new() -> Option<Nvidia> {
        /// Of the card that is the first for NVIDIA. Two cards in one PC are rare.
        const FIRST: c_uint = 0;
        unsafe {
            let library = LoadLibraryExW(w!("nvml.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32).ok()?;
            let find = |library: HMODULE, name: PCSTR| GetProcAddress(library, name);
            let start: unsafe extern "C" fn() -> c_int = std::mem::transmute(find(library, s!("nvmlInit_v2"))?);
            let device: unsafe extern "C" fn(c_uint, *mut *mut c_void) -> c_int =
                std::mem::transmute(find(library, s!("nvmlDeviceGetHandleByIndex_v2"))?);
            let temperature: unsafe extern "C" fn(*mut c_void, c_int, *mut c_uint) -> c_int =
                std::mem::transmute(find(library, s!("nvmlDeviceGetTemperature"))?);
            let mut found = std::ptr::null_mut();
            (start() == 0 && device(FIRST, &mut found) == 0).then_some(Nvidia { device: found, temperature })
        }
    }

    fn degrees(&self) -> Option<f64> {
        const OF_THE_CHIP: c_int = 0;
        let mut degrees = 0;
        let done = unsafe { (self.temperature)(self.device, OF_THE_CHIP, &mut degrees) };
        (done == 0).then_some(degrees.into())
    }
}
