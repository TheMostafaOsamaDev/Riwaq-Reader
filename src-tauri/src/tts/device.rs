//! How much memory this machine has for a voice model.
//!
//! The manifest says what each model needs (`requirements.minRamMb`); the
//! page compares it with this and marks a model that will not fit, rather
//! than letting someone download hundreds of MB that get the app killed.

/// The machine's memory in MB, as it is sold: the kernel keeps some back, so
/// a "4 GB" phone reports about 3.7, and is rounded up to 4096. `None` when
/// the system does not say.
///
/// A 32-bit app can address 4 GB at most and in practice about half of that
/// for one engine, whatever the machine has.
pub fn ram_mb() -> Option<u64> {
    let mb = nominal_mb(total_bytes()?);
    Some(if cfg!(target_pointer_width = "32") {
        mb.min(2048)
    } else {
        mb
    })
}

fn nominal_mb(bytes: u64) -> u64 {
    bytes.div_ceil(1 << 30) * 1024
}

#[cfg(any(target_os = "linux", target_os = "android"))]
fn total_bytes() -> Option<u64> {
    parse_meminfo(&std::fs::read_to_string("/proc/meminfo").ok()?)
}

/// `MemTotal:        3921112 kB`
#[cfg(any(target_os = "linux", target_os = "android", test))]
fn parse_meminfo(s: &str) -> Option<u64> {
    let line = s.lines().find_map(|l| l.strip_prefix("MemTotal:"))?;
    let kb: u64 = line.trim().strip_suffix("kB")?.trim().parse().ok()?;
    (kb > 0).then_some(kb * 1024)
}

#[cfg(target_os = "macos")]
fn total_bytes() -> Option<u64> {
    use std::ffi::{c_char, c_int, c_void};
    extern "C" {
        fn sysctlbyname(
            name: *const c_char,
            old: *mut c_void,
            old_len: *mut usize,
            new: *mut c_void,
            new_len: usize,
        ) -> c_int;
    }
    let mut bytes = 0u64;
    let mut len = std::mem::size_of::<u64>();
    // SAFETY: hw.memsize is a u64, and `len` says so to the kernel.
    let rc = unsafe {
        sysctlbyname(
            c"hw.memsize".as_ptr(),
            (&mut bytes as *mut u64).cast(),
            &mut len,
            std::ptr::null_mut(),
            0,
        )
    };
    (rc == 0 && bytes > 0).then_some(bytes)
}

#[cfg(windows)]
fn total_bytes() -> Option<u64> {
    /// MEMORYSTATUSEX
    #[repr(C)]
    #[derive(Default)]
    struct MemoryStatus {
        length: u32,
        load: u32,
        total_phys: u64,
        rest: [u64; 6],
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalMemoryStatusEx(status: *mut MemoryStatus) -> i32;
    }
    let mut s = MemoryStatus {
        length: std::mem::size_of::<MemoryStatus>() as u32,
        ..Default::default()
    };
    // SAFETY: the struct has the documented layout and carries its own size.
    let ok = unsafe { GlobalMemoryStatusEx(&mut s) };
    (ok != 0 && s.total_phys > 0).then_some(s.total_phys)
}

#[cfg(not(any(
    target_os = "linux",
    target_os = "android",
    target_os = "macos",
    windows
)))]
fn total_bytes() -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_4_gb_phone_counts_as_4_gb() {
        let b = parse_meminfo("MemTotal:        3921112 kB\nMemFree:  1 kB\n").unwrap();
        assert_eq!(nominal_mb(b), 4096);
        // ...and a 3 GB one does not.
        assert_eq!(nominal_mb(2_900_000 * 1024), 3072);
        assert_eq!(nominal_mb(8 << 30), 8192);
    }

    #[test]
    fn unreadable_meminfo_is_unknown_not_zero() {
        assert_eq!(parse_meminfo(""), None);
        assert_eq!(parse_meminfo("MemTotal: lots"), None);
    }

    #[test]
    fn this_machine_reports_its_memory() {
        assert!(ram_mb().unwrap() >= 1024);
    }
}
