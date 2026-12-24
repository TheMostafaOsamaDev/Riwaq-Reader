//! ONNX Runtime plumbing shared by every voice runtime (f5, tinyvoca, catt).

use ort::ep;
use ort::session::{
    builder::{AutoDevicePolicy, GraphOptimizationLevel},
    Session,
};
use std::path::Path;
use std::sync::OnceLock;

fn env() -> Result<&'static ort::environment::Environment, String> {
    static ENV: OnceLock<Result<ort::environment::Environment, String>> = OnceLock::new();
    ENV.get_or_init(|| {
        ort::init()
            .with_name("riwaq-tts")
            .build()
            .map_err(|e| e.to_string())
    })
    .as_ref()
    .map_err(Clone::clone)
}

/// A CPU session for the graph at `path`.
///
/// CPU only, explicitly. ort's default device policy registers CoreML on
/// macOS (and NNAPI on Android), and on SILMA's graph CoreML was two orders
/// of magnitude slower than the CPU: over ten minutes for one paragraph,
/// against about six seconds.
///
/// No memory arena and no memory pattern. Both cache allocations by tensor
/// shape and never give them back, and every graph here sees a new shape
/// with each input (text length, a KV cache growing frame by frame). With
/// them on, MOSS climbed from about 0.9 GB to 4.3 GB over five paragraphs
/// and Android's low-memory killer closed the app mid-chapter; with them
/// off it stays level after the first paragraph.
pub fn session(path: &Path, threads: usize) -> Result<Session, String> {
    Session::builder(env()?)
        .map_err(|e| e.to_string())?
        .with_no_environment_execution_providers()
        .map_err(|e| e.to_string())?
        .with_auto_device(AutoDevicePolicy::PreferCPU)
        .map_err(|e| e.to_string())?
        .with_execution_providers([ep::CPU::default().with_arena_allocator(false).build()])
        .map_err(|e| e.to_string())?
        .with_memory_pattern(false)
        .map_err(|e| e.to_string())?
        .with_optimization_level(GraphOptimizationLevel::All)
        .map_err(|e| e.to_string())?
        .with_intra_threads(threads)
        .map_err(|e| e.to_string())?
        .commit_from_file(path)
        .map_err(|e| format!("{}: {e}", path.display()))
}

/// Threads for inference: the machine's cores, capped. More than 4 gains
/// little on these small graphs and starves the UI on a phone.
pub fn threads(cap: usize) -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .clamp(1, cap)
}
