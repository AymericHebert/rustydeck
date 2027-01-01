fn main() {
    println!("cargo:rerun-if-changed=web/dist");
    #[cfg(windows)]
    resources();
}

/// The icons, version and manifest. Runs only when building on Windows.
#[cfg(windows)]
fn resources() {
    println!("cargo:rerun-if-changed=assets/icon");
    println!("cargo:rerun-if-changed=rustydeck.manifest");
    embed_resource::compile("rustydeck.rc", embed_resource::NONE).manifest_required().expect("the icons are added");
}
