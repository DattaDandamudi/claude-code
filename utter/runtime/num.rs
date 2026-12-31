//! Numbers to text and back. Rust's core library does both exactly: the shortest text that reads back as the same number.
#![no_std]
use core::fmt::Write;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {}
}
struct Out(*mut u8, usize);
impl Write for Out {
    fn write_str(&mut self, s: &str) -> core::fmt::Result {
        for b in s.bytes() {
            if self.1 < 400 {
                unsafe { *self.0.add(self.1) = b }
                self.1 += 1;
            }
        }
        Ok(())
    }
}
/// Writes at most 400 bytes. `decimals` below zero means "as many as needed".
#[no_mangle]
pub extern "C" fn num_format(v: f64, decimals: i32, out: *mut u8) -> usize {
    let mut o = Out(out, 0);
    let v = if v == 0.0 { 0.0 } else { v };
    let size = if v < 0.0 { -v } else { v };
    let _ = if v != v {
        o.write_str("not a number")
    } else if size == f64::INFINITY {
        o.write_str(if v > 0.0 { "infinity" } else { "-infinity" })
    } else if decimals >= 0 && size < 1e21 {
        write!(o, "{:.*}", decimals as usize, v)
    } else if size != 0.0 && !(1e-7..1e21).contains(&size) {
        write!(o, "{:e}", v)
    } else {
        write!(o, "{}", v)
    };
    o.1
}
#[no_mangle]
pub extern "C" fn num_parse(p: *const u8, n: usize, out: &mut f64) -> bool {
    let b = unsafe { core::slice::from_raw_parts(p, n) };
    if b.is_empty() || !b.iter().all(|c| matches!(c, b'0'..=b'9' | b'.' | b'-' | b'+' | b'e' | b'E')) {
        return false;
    }
    match core::str::from_utf8(b).ok().and_then(|s| s.parse().ok()) {
        Some(v) => {
            *out = v;
            true
        }
        None => false,
    }
}
