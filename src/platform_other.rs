//! rustydeck is a Windows program. This stand-in lets the server and the pages be tested on Linux.

pub fn only_one() -> Option<()> {
    Some(())
}

pub fn open(page: &str) {
    println!("{page}");
}

pub fn complain(text: &str) {
    eprintln!("{text}");
}

pub fn public_networks() -> Vec<String> {
    Vec::new()
}

pub fn run(_page: &str) {
    loop {
        std::thread::park();
    }
}
