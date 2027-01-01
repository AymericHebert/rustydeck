//! The installed programs, as Windows' own Start menu lists them: desktop programs and store apps alike.

use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{
    BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, DeleteObject, GetDC, GetDIBits, GetObjectW, HBITMAP, ReleaseDC,
};
use windows::Win32::Storage::EnhancedStorage::PKEY_Link_TargetParsingPath;
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoTaskMemFree, CoUninitialize};
use windows::Win32::UI::Shell::{
    BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, IShellItem2, IShellItemImageFactory, KF_FLAG_DEFAULT,
    SHCreateItemFromParsingName, SHGetKnownFolderItem, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING, SIIGBF_ICONONLY,
};
use windows::core::{HSTRING, Interface, PWSTR, Result};

use crate::edit::Program;

/// Large enough for a tile of 2 by 2 on the iPad's sharp screen
const ACROSS: i32 = 192;

/// COM for the time of some work on this thread.
pub struct Com(bool);

impl Com {
    pub fn start() -> Com {
        Com(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok())
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

/// Takes over a text from Windows.
pub fn text(from: PWSTR) -> String {
    let text = unsafe { from.to_string() }.unwrap_or_default();
    unsafe { CoTaskMemFree(Some(from.0.cast())) };
    text
}

/// By name.
pub fn programs() -> Vec<Program> {
    let _com = Com::start();
    let mut found = list().unwrap_or_else(|e| {
        log::warn!("listing the programs: {e}");
        Vec::new()
    });
    found.retain(is_program);
    found.sort_by_cached_key(|p| p.name.to_lowercase());
    found
}

fn list() -> Result<Vec<Program>> {
    let mut found = Vec::new();
    unsafe {
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)?;
        let all: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        loop {
            let mut one = [None];
            all.Next(&mut one, None)?;
            let [Some(item)] = one else { return Ok(found) };
            let (Ok(name), Ok(id)) = (item.GetDisplayName(SIGDN_NORMALDISPLAY), item.GetDisplayName(SIGDN_PARENTRELATIVEPARSING)) else {
                continue;
            };
            found.push(Program { id: text(id), name: text(name), file: target(&item) });
        }
    }
}

/// The file name behind a shortcut. Store apps have none.
fn target(item: &IShellItem) -> Option<String> {
    let path = text(unsafe { item.cast::<IShellItem2>().ok()?.GetString(&PKEY_Link_TargetParsingPath) }.ok()?);
    path.rsplit('\\').next().filter(|name| !name.is_empty()).map(str::to_owned)
}

/// The Start menu also has manuals, links to websites, and programs that remove other programs.
fn is_program(found: &Program) -> bool {
    let removes = ["uninstall", "désinstaller"].iter().any(|word| found.name.to_lowercase().contains(word));
    let file = found.file.as_deref().unwrap_or_default().to_lowercase();
    let reads = [".txt", ".chm", ".htm", ".html", ".url", ".pdf", ".rtf"].iter().any(|end| file.ends_with(end));
    let website = ["http://", "https://"].iter().any(|start| found.id.starts_with(start));
    !(removes || reads || website || found.id.is_empty() || found.name.is_empty())
}

/// The program's icon, as a PNG.
pub fn program_picture(id: &str) -> Option<Vec<u8>> {
    let _com = Com::start();
    let path = HSTRING::from(format!("shell:AppsFolder\\{id}"));
    let drawn = || unsafe {
        let factory: IShellItemImageFactory = SHCreateItemFromParsingName(&path, None)?;
        factory.GetImage(SIZE { cx: ACROSS, cy: ACROSS }, SIIGBF_ICONONLY)
    };
    let bitmap: HBITMAP = drawn().map_err(|e| log::info!("the picture of a program: {e}")).ok()?;
    let pixels = pixels(bitmap);
    let _ = unsafe { DeleteObject(bitmap.into()) };
    let (width, height, pixels) = pixels?;
    png(width, height, &pixels).map_err(|e| log::warn!("the picture of a program: {e}")).ok()
}

/// Width, height, and red, green, blue and alpha of each pixel.
fn pixels(bitmap: HBITMAP) -> Option<(u32, u32, Vec<u8>)> {
    let mut about = BITMAP::default();
    let size = size_of::<BITMAP>() as i32;
    if unsafe { GetObjectW(bitmap.into(), size, Some((&raw mut about).cast())) } == 0 {
        return None;
    }
    let (width, height) = (u32::try_from(about.bmWidth).ok()?, about.bmHeight.unsigned_abs());
    let mut pixels = vec![0u8; width as usize * height as usize * 4];
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width as i32,
            // Negative means from top to bottom
            biHeight: -(height as i32),
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let lines = unsafe {
        let screen = GetDC(None);
        let lines = GetDIBits(screen, bitmap, 0, height, Some(pixels.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS);
        ReleaseDC(None, screen);
        lines
    };
    if lines == 0 {
        return None;
    }
    let solid = pixels.as_chunks::<4>().0.iter().all(|p| p[3] == 0);
    for p in pixels.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
        let alpha = u32::from(p[3]);
        if solid {
            p[3] = 255;
        } else if alpha != 0 {
            // Windows has already multiplied the colours with the alpha, and PNG wants them as they were
            p[..3].iter_mut().for_each(|c| *c = (u32::from(*c) * 255 / alpha).min(255) as u8);
        }
    }
    Some((width, height, pixels))
}

fn png(width: u32, height: u32, pixels: &[u8]) -> std::result::Result<Vec<u8>, png::EncodingError> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header()?;
    writer.write_image_data(pixels)?;
    writer.finish()?;
    Ok(out)
}
