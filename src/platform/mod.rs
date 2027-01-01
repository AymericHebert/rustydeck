//! What depends on Windows. Elsewhere, a stand-in writes down what would have happened, for the tests.

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(not(windows))]
mod other;
#[cfg(not(windows))]
pub use other::*;
