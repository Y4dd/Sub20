//! "Already there" on a folder that is watched, through real FFmpeg encodes
//! with "Delete them". Skipped (with a note) without FFmpeg, as `e2e.rs` is.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use sub20_core::ffmpeg::{self, Tools};
use sub20_core::settings::{Existing, Originals};
use sub20_core::watch::{WatchStatus, Watcher};
use sub20_core::Engine;

async fn until(watcher: &Watcher, what: &str, wanted: impl Fn(&WatchStatus) -> bool) {
    let deadline = Instant::now() + Duration::from_secs(120);
    while !wanted(&watcher.status()) {
        assert!(Instant::now() < deadline, "{what} didn't happen in 120 s: {:?}", watcher.status());
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn originals_already_there_go_to_the_bin_only_after_a_yes() {
    let Ok(tools) = Tools::locate(None, &[]) else {
        assert!(std::env::var_os("SUB20_E2E_STRICT").is_none(), "FFmpeg is not installed");
        eprintln!("skipped: FFmpeg is not installed");
        return;
    };
    let dir = tempfile::tempdir().unwrap();
    let inbox = dir.path().join("inbox");
    std::fs::create_dir_all(&inbox).unwrap();
    let mut cmd = tools.ffmpeg();
    cmd.args(["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=1", "-c:v", "libx264"])
        .arg(inbox.join("old1.mp4"));
    let made = ffmpeg::run(&mut cmd, Duration::from_secs(60)).await.unwrap();
    assert!(made.ok, "{}", made.stderr);
    for n in 2..=6 {
        std::fs::copy(inbox.join("old1.mp4"), inbox.join(format!("old{n}.mp4"))).unwrap();
    }

    // A bin of the test's own, never the system's.
    let binned: Arc<Mutex<Vec<PathBuf>>> = Arc::default();
    let bin = binned.clone();
    let to_bin = move |file: &Path| {
        bin.lock().unwrap().push(file.to_path_buf());
        std::fs::remove_file(file)
    };
    let data = dir.path().join("data");
    let engine = Engine::with_bin(&data, &dir.path().join("work"), Vec::new(), Arc::new(|_| {}), Box::new(to_bin));
    engine
        .settings()
        .update(|s| {
            s.watch.enabled = true;
            s.watch.folder = Some(inbox.clone());
            s.watch.compress = true;
            s.watch.originals = Originals::Delete;
            s.watch.stable_seconds = 1;
            s.watch.poll_seconds = 1;
        })
        .unwrap();
    let watcher = Watcher::new(engine.clone(), &data, Arc::new(|_| {}));
    watcher.reload();
    until(&watcher, "the first scan", |s| s.last_scan != 0).await;

    engine.settings().update(|s| s.watch.existing = Existing::ProcessExisting).unwrap();
    watcher.reload();
    until(&watcher, "the question", |s| s.waiting == 6).await;
    tokio::time::sleep(Duration::from_secs(5)).await; // Several scans.
    let status = watcher.status();
    assert_eq!((status.waiting, status.in_progress, status.done), (6, 0, 0), "{status:?}");
    assert!(binned.lock().unwrap().is_empty(), "an original went before the answer");

    watcher.decide(true);
    until(&watcher, "every clip compressed", |s| (s.done, s.failed, s.in_progress) == (6, 0, 0)).await;
    tokio::time::sleep(Duration::from_secs(5)).await;
    assert_eq!(watcher.status().done, 6, "none twice");
    let mut gone = binned.lock().unwrap().clone();
    gone.sort();
    assert_eq!(gone, (1..=6).map(|n| inbox.join(format!("old{n}.mp4"))).collect::<Vec<_>>());
    assert_eq!(std::fs::read_dir(&inbox).unwrap().count(), 6, "a result for each");
    engine.settings().update(|s| s.watch.enabled = false).unwrap();
    watcher.reload();
}
