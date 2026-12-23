//! Folder watch: put whatever appears in a folder on the bench, or compress
//! it straight away (`WatchSettings::compress`).
//!
//! The folder is scanned on a timer rather than through OS notifications.
//! That is slower to react but behaves the same on network shares, synced
//! folders and every platform, and it makes "has this file finished
//! copying?" easy to answer: wait until it stops changing.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::watch;

use crate::engine::{looks_generated, Engine, Failure, CANCELED};
use crate::history;
use crate::job::{JobSpec, Origin};
use crate::settings::{write_atomic, Existing, Originals, OutputMode, WatchSettings};

/// File types the watch picks up.
pub const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "mov", "avi", "webm", "m4v", "wmv", "flv", "mpeg", "mpg", "ts", "m2ts", "3gp", "3g2", "mts", "mxf",
    "ogv", "vob",
];

pub fn is_video(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| VIDEO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

/// A recording app's clip folder, offered so the watch can be pointed at it
/// in one click.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipFolder {
    /// The app that saves there, as people know it.
    pub app: String,
    pub path: PathBuf,
    /// Clips land in a subfolder per game.
    pub recursive: bool,
}

/// The clip folders of recording apps found at their default places in the
/// Videos folder. Windows only: that's where these apps run.
///
/// Steam isn't here: it keeps recordings as stream segments rather than video
/// files, and saves an exported clip wherever the player chooses.
pub fn clip_folders(videos: &Path) -> Vec<ClipFolder> {
    if cfg!(windows) {
        clip_folders_in(videos)
    } else {
        Vec::new()
    }
}

fn clip_folders_in(videos: &Path) -> Vec<ClipFolder> {
    [
        // The NVIDIA app: Instant Replay and recordings, one folder per game.
        ("NVIDIA app", "NVIDIA", true),
        // Xbox Game Bar (Win+Alt+R, Win+Alt+G).
        ("Xbox Game Bar", "Captures", false),
        // AMD Adrenalin's recorder, at the default its own page gives. Whether
        // it keeps a folder per game isn't confirmed; recursive is safe either way.
        ("AMD Adrenalin", "Radeon ReLive", true),
    ]
    .into_iter()
    .map(|(app, folder, recursive)| ClipFolder { app: app.into(), path: videos.join(folder), recursive })
    .filter(|found| found.path.is_dir())
    .collect()
}

/// Size and modification time: enough to tell whether a file changed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Fingerprint {
    size: u64,
    modified: u64,
}

/// The file's own size and date, asked of the file itself: exact even while
/// another program is still writing it.
fn fingerprint(path: &Path) -> Option<Fingerprint> {
    print_of(&std::fs::metadata(path).ok()?)
}

fn print_of(meta: &std::fs::Metadata) -> Option<Fingerprint> {
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs();
    Some(Fingerprint { size: meta.len(), modified })
}

/// A video found in the folder, with the size and date its directory listing
/// gave. Those come free with the listing on Windows, where asking the file
/// itself means opening it; but NTFS may not update them while a file is
/// still open for writing, so they only tell "unchanged since handled" and
/// anything else is asked of the file (`fingerprint`).
struct Found {
    path: PathBuf,
    listed: Option<Fingerprint>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Outcome {
    Done,
    /// Given up on: it couldn't be compressed, or somebody said to skip it.
    Failed,
    /// Was already there when the watch began, so only for
    /// [`Existing::ProcessExisting`]. Up to 0.9.7 a clip somebody said to skip
    /// was written like this too, so none is compressed without the question.
    Skipped,
    /// Handed over to go on the bench.
    Benched,
}

/// What the watch hands to the shell.
#[derive(Clone, Debug, PartialEq)]
pub enum Arrival {
    /// Clips to put on the bench (the window's, or the saved one while there
    /// is no window).
    Bench(Vec<PathBuf>),
    /// This many clips to compress are held for the question about a pile
    /// ([`Watcher::decide`]). Said once per pile.
    Pile(u32),
}

/// Takes what the watch hands over (the shell).
pub type Hand = Arc<dyn Fn(Arrival) + Send + Sync>;

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Seen {
    print: Fingerprint,
    outcome: Outcome,
}

/// What the watch remembers between runs.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Memory {
    folder: Option<PathBuf>,
    /// The "what was already here" snapshot has been taken for `folder`, as the
    /// settings show it. False again once they show something else, until the
    /// next look; if Sub20 closes before it, all that is unknown by then counts
    /// as already there.
    baselined: bool,
    files: HashMap<String, Seen>,
    /// How the last look saw the folder. Not saved: at a start the settings
    /// still say it, if `baselined`. shortcut: so a change goes unnoticed if it
    /// was made by hand while Sub20 was closed, or if Sub20 died between saving
    /// the settings and `reload`; save this (a format change) if that matters.
    #[serde(skip)]
    view: Option<View>,
}

/// The settings that decide which of the folder's videos the watch sees.
#[derive(Clone, Debug, PartialEq)]
struct View {
    recursive: bool,
    /// The results folder, left out. None where it makes no difference.
    results: Option<PathBuf>,
}

impl View {
    fn of(config: &WatchSettings) -> View {
        let results = match config.output_mode {
            OutputMode::Folder if config.recursive => config.output_folder.clone(),
            _ => None,
        };
        let inside = |results: &PathBuf| {
            config.folder.as_ref().is_some_and(|folder| results != folder && results.starts_with(folder))
        };
        View { recursive: config.recursive, results: results.filter(inside) }
    }

    /// The videos it shows, or `None` while the folder can't be read.
    /// shortcut: an empty mount point (Linux) reads as an empty folder, and what
    /// is mounted there later as new; watch for the device changing if that is seen.
    fn list(&self, folder: &Path) -> Option<Vec<Found>> {
        std::fs::read_dir(folder).ok()?;
        Some(candidates(folder, self.recursive, self.results.as_deref()))
    }
}

impl Memory {
    /// Was there when the watch began, and is still in the state `print`.
    fn was_there(&self, k: &str, print: Option<Fingerprint>) -> bool {
        self.files.get(k).is_some_and(|seen| seen.outcome == Outcome::Skipped && Some(seen.print) == print)
    }
}

/// Shown in Settings.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchStatus {
    pub running: bool,
    pub folder: Option<PathBuf>,
    /// Unix time of the last scan.
    pub last_scan: u64,
    pub in_progress: u32,
    pub done: u32,
    pub failed: u32,
    /// Clips put on the bench since the app opened.
    pub benched: u32,
    /// Why the watch cannot run, when it cannot.
    pub problem: Option<String>,
    /// Clips that arrived while Sub20 wasn't watching, or were there before it
    /// began, held until the user says whether to compress them
    /// ([`Watcher::decide`]). Zero when none are held.
    pub waiting: u32,
    /// Paused for this session ([`Watcher::pause`]): set up, but not looking.
    pub paused: bool,
}

/// More clips than this that arrived while Sub20 wasn't watching, or were in
/// a folder when it was chosen, are held for a question rather than all
/// compressed at once.
pub const PILE: usize = 5;

struct Shared {
    engine: Engine,
    memory_path: PathBuf,
    memory: Mutex<Memory>,
    status: Mutex<WatchStatus>,
    in_flight: Mutex<HashSet<String>>,
    /// Clips whose job was canceled this session (Cancel all, a quit, an
    /// update), in the state they were in. Never saved, so the next start
    /// compresses them; left alone until then, so a Cancel all sticks. A
    /// resume counts as a start and clears it.
    canceled: Mutex<HashMap<String, Fingerprint>>,
    /// Clips that failed for a reason that passes (`Failure::passes`: a full
    /// disk, an absent drive), in the state they were in. Never saved, so the
    /// next start tries them again, as a reload does; left alone until then.
    stuck: Mutex<HashMap<String, Fingerprint>>,
    /// Reloads so far. A clip in line during one fails by the settings before
    /// it, so it is new again rather than `stuck`. Raised with `stuck` locked.
    reloads: AtomicU32,
    /// No scan has run since Sub20 started or the watch was resumed, switched
    /// on, given a folder or set to compress, so what is new hasn't been asked about.
    launched: AtomicBool,
    /// The pile, while the question is open: each clip and the state the last
    /// scan saw it in, for a "Skip them" while the folder is away. shortcut: a
    /// clip that changed after that scan is new again once the folder is back;
    /// keep the skipped names for the session too if that is seen.
    held: Mutex<Option<HashMap<String, Fingerprint>>>,
    /// Clips that were already there and are to be compressed, in the state they
    /// were in: somebody said yes, or they are the few let in by `take_stock`.
    /// Never saved, so those marked [`Outcome::Skipped`] are asked about again
    /// at the next start. shortcut: the few have no mark until they are done, so
    /// a restart forgets they were there; save one (a format change) if it matters.
    agreed: Mutex<HashMap<String, Fingerprint>>,
    hand: Hand,
}

/// Owns the background scan. Call [`Watcher::reload`] whenever the watch
/// settings change.
pub struct Watcher {
    shared: Arc<Shared>,
    stop: Mutex<Option<watch::Sender<bool>>>,
    /// Paused until [`Watcher::resume`] or the next start; never saved.
    paused: AtomicBool,
}

impl Watcher {
    pub fn new(engine: Engine, data_dir: &Path, hand: Hand) -> Watcher {
        let memory_path = data_dir.join("watch.json");
        let mut memory: Memory = crate::settings::read_json(&memory_path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        let config = engine.settings().get().watch;
        if memory.baselined && memory.folder == config.folder {
            memory.view = Some(View::of(&config));
        }
        Watcher {
            shared: Arc::new(Shared {
                engine,
                memory_path,
                memory: Mutex::new(memory),
                status: Mutex::new(WatchStatus::default()),
                in_flight: Mutex::new(HashSet::new()),
                canceled: Mutex::new(HashMap::new()),
                stuck: Mutex::new(HashMap::new()),
                reloads: AtomicU32::new(0),
                launched: AtomicBool::new(true),
                held: Mutex::new(None),
                agreed: Mutex::new(HashMap::new()),
                hand,
            }),
            stop: Mutex::new(None),
            paused: AtomicBool::new(false),
        }
    }

    /// Stops looking at the folder for this session. Clips already being
    /// compressed finish. Only a running watch pauses: one with a problem
    /// shows the problem, and would come back paused once it was fixed.
    pub fn pause(&self) {
        if !self.status().running {
            return;
        }
        self.paused.store(true, Ordering::SeqCst);
        self.reload();
    }

    /// Looks at the folder again. What arrived during the pause is treated
    /// like what arrived while Sub20 was closed: more than [`PILE`] clips to
    /// compress are held for the question.
    pub fn resume(&self) {
        if self.paused.swap(false, Ordering::SeqCst) {
            self.shared.launched.store(true, Ordering::SeqCst);
            // Canceled clips are new again, as at a start: in a pile, they are asked about.
            self.shared.canceled.lock().expect("canceled lock").clear();
            self.reload();
        }
    }

    pub fn status(&self) -> WatchStatus {
        self.shared.status.lock().expect("status lock").clone()
    }

    /// Stops the current scan loop and starts a new one if the settings ask
    /// for it. Clips that failed for a reason that passes are tried again.
    /// Must be called from within a Tokio runtime.
    pub fn reload(&self) {
        // Held to the end, so of two at once the later one's settings and pause count.
        let mut running = self.stop.lock().expect("stop lock");
        if let Some(stop) = running.take() {
            let _ = stop.send(true);
        }
        // Waits for a scan under way; one that comes later sees it was stopped.
        let mut memory = self.shared.memory.lock().expect("memory lock");
        let config = self.shared.engine.settings().get().watch;
        // Switching the watch off ends a pause; switching it on again watches.
        if !config.enabled {
            self.paused.store(false, Ordering::SeqCst);
        }
        let paused = self.paused.load(Ordering::SeqCst);
        let no_results_folder = config.output_mode == OutputMode::Folder && config.output_folder.is_none();
        // What other settings bring into view was already there.
        if let (Some(folder), true) = (&config.folder, config.folder == memory.folder) {
            let baselined = memory.view.as_ref() == Some(&View::of(&config));
            if memory.baselined != baselined {
                memory.baselined = baselined;
                save(&self.shared, &memory);
            }
            // No scan is coming to look, and what is saved from now on is new.
            if !memory.baselined && (paused || !config.enabled || no_results_folder) {
                if let Some(files) = View::of(&config).list(folder) {
                    take_stock(&self.shared, &config, folder, &files, &mut memory);
                }
            }
        }
        let retried = {
            let mut stuck = self.shared.stuck.lock().expect("stuck lock");
            self.shared.reloads.fetch_add(1, Ordering::SeqCst);
            std::mem::take(&mut *stuck).len() as u32
        };
        let mut status = self.shared.status.lock().expect("status lock");
        // A question about a pile stays open while the folder stays the same,
        // but not about what was already there once that is skipped again. The
        // bench takes any number, so there is nothing to ask.
        let mut held = self.shared.held.lock().expect("held lock");
        let mut agreed = self.shared.agreed.lock().expect("agreed lock");
        let over = !config.enabled || !config.compress || config.folder != memory.folder;
        if (over || config.existing == Existing::NewOnly) && !agreed.is_empty() {
            for (k, let_in) in agreed.drain() {
                // One of the few let in, not marked until now: see `take_stock`.
                let print = fingerprint(Path::new(&k)).unwrap_or(let_in);
                memory.files.entry(k).or_insert(Seen { print, outcome: Outcome::Skipped });
            }
            save(&self.shared, &memory);
        }
        if over {
            // Unanswered, so the next scan asks again, as at a start.
            self.shared.launched.store(true, Ordering::SeqCst);
            *held = None;
        } else if let (Existing::NewOnly, Some(keys)) = (config.existing, held.as_mut()) {
            keys.retain(|k, seen| !memory.was_there(k, fingerprint(Path::new(k)).or(Some(*seen))));
        }
        drop(agreed);
        let waiting = held.as_ref().map_or(0, |keys| keys.len() as u32);
        drop(held);
        *status = WatchStatus {
            done: status.done,
            failed: status.failed.saturating_sub(retried),
            benched: status.benched,
            waiting,
            // Jobs outlive a reload, and a paused watch runs no scan to count them.
            in_progress: self.shared.in_flight.lock().expect("flight lock").len() as u32,
            ..WatchStatus::default()
        };
        if !config.enabled {
            return;
        }
        let Some(folder) = config.folder.clone().filter(|f| f.is_dir()) else {
            status.problem = Some("Choose a folder that exists.".into());
            return;
        };
        if no_results_folder {
            status.problem = Some("Choose where the results go.".into());
            return;
        }
        status.folder = Some(folder.clone());
        if paused {
            status.paused = true;
            return;
        }
        status.running = true;
        drop(status);

        // A different folder starts from a clean slate.
        if memory.folder.as_ref() != Some(&folder) {
            *memory = Memory { folder: Some(folder.clone()), ..Memory::default() };
        }
        drop(memory);

        let (stop_tx, stop_rx) = watch::channel(false);
        *running = Some(stop_tx);
        tokio::spawn(scan_loop(self.shared.clone(), config, folder, stop_rx));
    }

    /// Answers the question about a pile: compress it, or skip it for good.
    pub fn decide(&self, compress: bool) {
        // First, so the answer is never given in the middle of a scan.
        let mut memory = self.shared.memory.lock().expect("memory lock");
        let Some(held) = self.shared.held.lock().expect("held lock").take() else { return };
        if compress {
            let there = held.into_iter().filter(|(k, _)| memory.was_there(k, fingerprint(Path::new(k))));
            self.shared.agreed.lock().expect("agreed lock").extend(there);
        } else {
            for (k, asked) in held {
                // Out of reach (a drive, a share): as it was when last seen.
                let print = fingerprint(Path::new(&k)).unwrap_or(asked);
                memory.files.insert(k, Seen { print, outcome: Outcome::Failed });
            }
            save(&self.shared, &memory);
        }
        self.shared.status.lock().expect("status lock").waiting = 0;
    }
}

/// Files that are new or changed since the watch last handled them.
fn arrivals(files: &[Found], memory: &Memory, in_flight: &HashSet<String>) -> Vec<(String, Fingerprint)> {
    files
        .iter()
        .filter_map(|found| {
            let k = key(&found.path);
            let print = fingerprint(&found.path)?;
            let handled = memory.files.get(&k).is_some_and(|seen| seen.print == print);
            (!handled && !in_flight.contains(&k)).then_some((k, print))
        })
        .collect()
}

fn candidates(root: &Path, recursive: bool, skip: Option<&Path>) -> Vec<Found> {
    let mut found = Vec::new();
    let mut pending = vec![root.to_path_buf()];
    while let Some(dir) = pending.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                continue;
            }
            let Ok(kind) = entry.file_type() else { continue };
            // A link is followed, as before: to a folder, or to a video.
            let linked = kind.is_symlink();
            if kind.is_dir() || (linked && path.is_dir()) {
                // Never descend into our own output or "processed" folders.
                if recursive && name != "processed" && Some(path.as_path()) != skip {
                    pending.push(path);
                }
                continue;
            }
            let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            if is_video(&path) && !looks_generated(&stem) {
                let listed =
                    if linked { fingerprint(&path) } else { entry.metadata().ok().as_ref().and_then(print_of) };
                found.push(Found { path, listed });
            }
        }
    }
    found.sort_by(|a, b| a.path.cmp(&b.path));
    found
}

async fn scan_loop(shared: Arc<Shared>, config: WatchSettings, folder: PathBuf, mut stop: watch::Receiver<bool>) {
    let mut settling: HashMap<String, (Fingerprint, Instant)> = HashMap::new();
    loop {
        scan(&shared, &config, &folder, &mut settling, &stop);
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(u64::from(config.poll_seconds))) => {}
            _ = stop.changed() => return,
        }
    }
}

fn scan(
    shared: &Arc<Shared>,
    config: &WatchSettings,
    folder: &Path,
    settling: &mut HashMap<String, (Fingerprint, Instant)>,
    stop: &watch::Receiver<bool>,
) {
    // Away for now (a drive, a share): nothing to go by.
    let Some(files) = View::of(config).list(folder) else { return };
    let now = Instant::now();

    let mut memory = shared.memory.lock().expect("memory lock");
    // Stopped while it listed the folder: the settings have changed since.
    if *stop.borrow() {
        return;
    }
    let to_do = config.existing == Existing::ProcessExisting;
    if !memory.baselined && !take_stock(shared, config, folder, &files, &mut memory) {
        return;
    }

    // Many clips that arrived while Sub20 was closed wait for a question,
    // rather than all starting at once on a computer that may be busy. On
    // the bench they cost nothing, so there is nothing to ask.
    let mut held = shared.held.lock().expect("held lock").clone().unwrap_or_default();
    let mut asking = false;
    if config.compress && shared.launched.swap(false, Ordering::SeqCst) {
        let mut new = arrivals(&files, &memory, &shared.in_flight.lock().expect("flight lock"));
        // Left alone until the next start or a resume, whatever the answer.
        let canceled = shared.canceled.lock().expect("canceled lock");
        new.retain(|(k, _)| !canceled.contains_key(k));
        if new.len() > PILE {
            held = new.into_iter().collect();
            asking = true;
        }
    }

    let mut ready = Vec::new();
    for Found { path, listed } in files {
        let k = key(&path);
        if let Some(seen) = held.get_mut(&k) {
            // Asked of the file, since a listing lags while it is being saved.
            // shortcut: opens each held clip at every scan until the answer; go
            // by `listed` for old ones if a pile of thousands is ever slow.
            *seen = fingerprint(&path).unwrap_or(*seen);
            continue;
        }
        // Most files are ones handled long ago, and the listing says so
        // without opening them (thousands, in a busy clip folder).
        let handled = memory.files.get(&k).filter(|seen| !(to_do && seen.outcome == Outcome::Skipped));
        let handled = handled.map(|seen| seen.print);
        if listed.is_some() && listed == handled {
            continue;
        }
        let Some(print) = fingerprint(&path) else { continue };
        if handled == Some(print) {
            continue; // Already handled in this exact state.
        }
        if shared.in_flight.lock().expect("flight lock").contains(&k) {
            continue;
        }
        if shared.canceled.lock().expect("canceled lock").get(&k) == Some(&print)
            || shared.stuck.lock().expect("stuck lock").get(&k) == Some(&print)
        {
            continue;
        }
        // Asked about however few there are: see `Outcome::Skipped`.
        if config.compress
            && memory.was_there(&k, Some(print))
            && !shared.agreed.lock().expect("agreed lock").contains_key(&k)
        {
            held.insert(k, print);
            asking = true;
            continue;
        }
        match settling.get(&k) {
            Some((previous, since)) if *previous == print => {
                if now.duration_since(*since) >= Duration::from_secs(u64::from(config.stable_seconds)) {
                    settling.remove(&k);
                    ready.push((path, k, print));
                }
            }
            _ => {
                settling.insert(k, (print, now));
            }
        }
    }
    let pile = asking.then_some(held.len() as u32);
    if !held.is_empty() {
        shared.status.lock().expect("status lock").waiting = held.len() as u32;
        *shared.held.lock().expect("held lock") = Some(held);
    }
    if !config.compress && !ready.is_empty() {
        // Marked first, so a clip is handed over once, whatever the bench
        // then does with it.
        for (_, k, print) in &ready {
            memory.files.insert(k.clone(), Seen { print: *print, outcome: Outcome::Benched });
        }
        save(shared, &memory);
        drop(memory);
        let count = ready.len() as u32;
        (shared.hand)(Arrival::Bench(ready.into_iter().map(|(path, _, _)| path).collect()));
        shared.status.lock().expect("status lock").benched += count;
        ready = Vec::new();
    } else {
        drop(memory);
    }
    // Said with no lock held, as the bench is: the shell may ask the status.
    if let Some(count) = pile {
        (shared.hand)(Arrival::Pile(count));
    }

    for (path, k, print) in ready {
        dispatch(shared, config, path, k, print);
    }
    let mut status = shared.status.lock().expect("status lock");
    status.last_scan = history::now();
    status.in_progress = shared.in_flight.lock().expect("flight lock").len() as u32;
}

/// Marks what is already there: everything in a new folder, else what the
/// watch's settings have brought into view since it last looked. False if the
/// folder went away meanwhile.
/// shortcut: a subfolder that can't be read just then counts as new once it
/// can; have `candidates` name those if it is ever seen.
fn take_stock(shared: &Shared, config: &WatchSettings, folder: &Path, files: &[Found], memory: &mut Memory) -> bool {
    let in_view = match &memory.view {
        Some(last) => last.list(folder),
        None => Some(Vec::new()),
    };
    let Some(in_view) = in_view else { return false };
    let in_view: HashSet<PathBuf> = in_view.into_iter().map(|found| found.path).collect();
    // shortcut: a renamed result is known only by its history entry, so not
    // once that is gone, nor if it was renamed outside Sub20; mark results themselves if that matters.
    let made: HashSet<(PathBuf, u64)> =
        shared.engine.history().list().into_iter().map(|e| (e.result.output, e.result.size_bytes)).collect();
    let held = shared.held.lock().expect("held lock").clone().unwrap_or_default();
    let mut there = Vec::new();
    for Found { path, .. } in files {
        let k = key(path);
        // Asked about already, or seen before: not for the settings to decide.
        if in_view.contains(path) || held.contains_key(&k) {
            continue;
        }
        let Some(print) = fingerprint(path) else { continue };
        if memory.files.get(&k).is_some_and(|seen| seen.print == print) {
            continue;
        }
        if made.contains(&(path.clone(), print.size)) {
            memory.files.insert(k, Seen { print, outcome: Outcome::Done });
        } else {
            there.push((k, print));
        }
    }
    // A few to compress go straight in, as a few new ones do; the rest are
    // taken up from here by the scan, once somebody has said so.
    if config.existing == Existing::ProcessExisting && config.compress && there.len() <= PILE {
        shared.agreed.lock().expect("agreed lock").extend(there);
    } else {
        let mut agreed = shared.agreed.lock().expect("agreed lock");
        for (k, print) in there {
            // An earlier yes, or being let in as one of a few, was for that time.
            agreed.remove(&k);
            memory.files.insert(k, Seen { print, outcome: Outcome::Skipped });
        }
    }
    memory.baselined = true;
    memory.view = Some(View::of(config));
    save(shared, memory);
    true
}

fn key(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn save(shared: &Shared, memory: &Memory) {
    if let Ok(text) = serde_json::to_string(memory) {
        if let Err(e) = write_atomic(&shared.memory_path, &text) {
            log::warn!("could not save folder-watch state: {e}");
        }
    }
}

fn dispatch(shared: &Arc<Shared>, config: &WatchSettings, path: PathBuf, k: String, print: Fingerprint) {
    let settings = shared.engine.settings().get();
    let options = config
        .profile
        .as_deref()
        .and_then(|name| settings.profile(name))
        .map(|p| p.options.clone())
        .unwrap_or_else(|| settings.default_options());
    let output_dir = match config.output_mode {
        OutputMode::Folder => config.output_folder.clone(),
        OutputMode::SameFolder | OutputMode::Replace => None,
    };
    shared.in_flight.lock().expect("flight lock").insert(k.clone());
    let reloads = shared.reloads.load(Ordering::SeqCst);
    let (_, outcome) = shared.engine.submit_and_wait(JobSpec {
        input: path.clone(),
        trim: None,
        options,
        output_dir,
        origin: Origin::Watch,
        output_name: None,
        replace_original: false,
    });

    let shared = shared.clone();
    let originals = config.originals;
    tokio::spawn(async move {
        let result =
            outcome.await.unwrap_or_else(|_| Err(Failure { message: "the job was dropped".into(), passes: false }));
        if matches!(&result, Err(failure) if failure.message == CANCELED) {
            // Not a failure: recorded as one, the clip would never be compressed.
            shared.canceled.lock().expect("canceled lock").insert(k.clone(), print);
            // The yes was for once: after a resume it is asked about again.
            if shared.memory.lock().expect("memory lock").was_there(&k, Some(print)) {
                shared.agreed.lock().expect("agreed lock").remove(&k);
            }
            shared.in_flight.lock().expect("flight lock").remove(&k);
            let mut status = shared.status.lock().expect("status lock");
            status.in_progress = shared.in_flight.lock().expect("flight lock").len() as u32;
            return;
        }
        let outcome = match &result {
            // Cut short by its source: the original stays, as it holds more.
            Ok(result) if originals == Originals::Delete && result.short_of.is_some() => Outcome::Done,
            Ok(result) => {
                let to_bin = |file: &Path| shared.engine.to_bin(file);
                if let Err(e) = put_away(&path, &result.output, originals, to_bin) {
                    log::warn!("folder watch could not tidy {}: {e}", path.display());
                }
                Outcome::Done
            }
            Err(failure) => {
                log::warn!("folder watch could not compress {}: {failure}", path.display());
                Outcome::Failed
            }
        };
        let mut again = false;
        if matches!(&result, Err(failure) if failure.passes) {
            let mut stuck = shared.stuck.lock().expect("stuck lock");
            again = shared.reloads.load(Ordering::SeqCst) != reloads;
            if !again {
                stuck.insert(k.clone(), print);
            }
        } else {
            let mut memory = shared.memory.lock().expect("memory lock");
            memory.files.insert(k.clone(), Seen { print, outcome });
            save(&shared, &memory);
        }
        // Only now, so no scan finds the clip neither in progress nor handled.
        shared.in_flight.lock().expect("flight lock").remove(&k);
        let mut status = shared.status.lock().expect("status lock");
        match outcome {
            Outcome::Done => status.done += 1,
            _ if again => {}
            _ => status.failed += 1,
        }
        status.in_progress = shared.in_flight.lock().expect("flight lock").len() as u32;
    });
}

/// Applies the "what happens to the original" choice after a good result.
/// "Delete" sends it to the system bin through `to_bin`, never deletes it
/// for good: an original only ever goes to the bin (CLAUDE.md, hard rules).
fn put_away(
    source: &Path,
    output: &Path,
    originals: Originals,
    to_bin: impl Fn(&Path) -> std::io::Result<()>,
) -> std::io::Result<()> {
    match originals {
        Originals::Keep => Ok(()),
        Originals::Delete => to_bin(source),
        Originals::Move => {
            let dir = output.parent().unwrap_or(Path::new(".")).join("processed");
            std::fs::create_dir_all(&dir)?;
            // Two originals of one name finishing at once must not both pick
            // the free name: `rename` replaces, and the first would be lost.
            let naming = crate::output::naming();
            let name = source.file_name().unwrap_or_default();
            let mut destination = dir.join(name);
            let mut n = 2;
            while destination.exists() {
                let stem = source.file_stem().unwrap_or_default().to_string_lossy();
                let ext = source.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
                destination = dir.join(format!("{stem}-{n}{ext}"));
                n += 1;
            }
            if std::fs::rename(source, &destination).is_ok() {
                return Ok(());
            }
            // Rename fails across drives: hold the name with an empty file,
            // then copy without the lock (a copy can take a while) and delete.
            std::fs::OpenOptions::new().write(true).create_new(true).open(&destination)?;
            drop(naming);
            if let Err(error) = std::fs::copy(source, &destination) {
                // The source was never touched, so the copy is never the only one.
                let _ = std::fs::remove_file(&destination);
                return Err(error);
            }
            std::fs::remove_file(source)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clip_folders_are_offered_only_where_they_exist() {
        let videos = tempfile::tempdir().unwrap();
        assert!(clip_folders_in(videos.path()).is_empty());

        std::fs::create_dir_all(videos.path().join("NVIDIA").join("The Finals")).unwrap();
        std::fs::write(videos.path().join("Captures"), b"a file, not a folder").unwrap();
        let found = clip_folders_in(videos.path());
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].app, "NVIDIA app");
        assert_eq!(found[0].path, videos.path().join("NVIDIA"));
        assert!(found[0].recursive, "the NVIDIA app saves a folder per game");

        std::fs::remove_file(videos.path().join("Captures")).unwrap();
        std::fs::create_dir(videos.path().join("Captures")).unwrap();
        let apps: Vec<_> = clip_folders_in(videos.path()).into_iter().map(|f| f.app).collect();
        assert_eq!(apps, ["NVIDIA app", "Xbox Game Bar"]);

        std::fs::create_dir(videos.path().join("Radeon ReLive")).unwrap();
        let found = clip_folders_in(videos.path());
        assert_eq!(
            found.iter().map(|f| f.app.as_str()).collect::<Vec<_>>(),
            ["NVIDIA app", "Xbox Game Bar", "AMD Adrenalin"]
        );
        assert_eq!(found[2].path, videos.path().join("Radeon ReLive"));
        assert!(found[2].recursive);
    }

    #[test]
    fn finds_videos_and_skips_our_own_output() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::create_dir_all(root.join("processed")).unwrap();
        for name in ["a.mp4", "b.MOV", "notes.txt", "a-10mb.mp4", ".hidden.mp4", "sub/c.mkv", "processed/d.mp4"] {
            std::fs::write(root.join(name), b"x").unwrap();
        }
        let names = |recursive| -> Vec<String> {
            candidates(root, recursive, None)
                .iter()
                .map(|found| found.path.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/"))
                .collect()
        };
        assert_eq!(names(false), ["a.mp4", "b.MOV"]);
        // A closed file's listing agrees with the file itself, so a handled
        // file is skipped without being opened.
        for found in candidates(root, true, None) {
            assert!(found.listed.is_some());
            assert_eq!(found.listed, fingerprint(&found.path), "{}", found.path.display());
        }
        assert_eq!(names(true), ["a.mp4", "b.MOV", "sub/c.mkv"]);
    }

    /// A watcher as Sub20 makes one at launch, over `inbox`, new files only,
    /// compressing straight away.
    fn launch(root: &Path, inbox: &Path) -> Watcher {
        launch_with(root, inbox, true, piles(&Arc::default()))
    }

    /// A compressing watch's hand: notes each pile it is told about.
    fn piles(said: &Arc<Mutex<Vec<u32>>>) -> Hand {
        let said = said.clone();
        Arc::new(move |arrival| match arrival {
            Arrival::Pile(count) => said.lock().unwrap().push(count),
            Arrival::Bench(_) => panic!("a compressing watch benched a clip"),
        })
    }

    fn launch_with(root: &Path, inbox: &Path, compress: bool, bench: Hand) -> Watcher {
        let engine = Engine::new(&root.join("data"), &root.join("work"), Vec::new(), Arc::new(|_| {}));
        engine
            .settings()
            .update(|s| {
                s.watch.enabled = true;
                s.watch.folder = Some(inbox.to_path_buf());
                s.watch.compress = compress;
                s.watch.stable_seconds = 2;
                s.watch.poll_seconds = 2;
            })
            .unwrap();
        let watcher = Watcher::new(engine, &root.join("data"), bench);
        watcher.reload();
        watcher
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn new_clips_go_on_the_bench_once_and_are_not_compressed() {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        std::fs::create_dir_all(&inbox).unwrap();
        std::fs::write(inbox.join("old.mp4"), b"already there").unwrap();
        let handed: Arc<Mutex<Vec<PathBuf>>> = Arc::default();
        let bench = |handed: &Arc<Mutex<Vec<PathBuf>>>| -> Hand {
            let handed = handed.clone();
            Arc::new(move |arrival| match arrival {
                Arrival::Bench(paths) => handed.lock().unwrap().extend(paths),
                Arrival::Pile(_) => panic!("the bench was asked about a pile"),
            })
        };

        let first = launch_with(dir.path(), &inbox, false, bench(&handed));
        tokio::time::sleep(Duration::from_millis(300)).await;
        // Seven at once: on the bench there is no question about a pile.
        for n in 1..=7 {
            std::fs::write(inbox.join(format!("clip{n}.mp4")), b"not really a video").unwrap();
        }
        // Settled after two scans two seconds apart.
        tokio::time::sleep(Duration::from_millis(4600)).await;
        let mut names: Vec<_> =
            handed.lock().unwrap().iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, (1..=7).map(|n| format!("clip{n}.mp4")).collect::<Vec<_>>(), "not the one already there");
        let status = first.status();
        assert_eq!((status.waiting, status.benched, status.in_progress, status.done), (0, 7, 0, 0), "{status:?}");
        drop(first);

        // A relaunch doesn't hand them over again.
        let again = launch_with(dir.path(), &inbox, false, bench(&handed));
        tokio::time::sleep(Duration::from_millis(4600)).await;
        assert_eq!(handed.lock().unwrap().len(), 7);
        assert_eq!(again.status().benched, 0);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pile_that_arrived_while_closed_waits_for_an_answer() {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        std::fs::create_dir_all(&inbox).unwrap();

        // The first run only notes what is already there.
        let first = launch(dir.path(), &inbox);
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(first.status().waiting, 0);
        drop(first);

        // Seven clips land while Sub20 is closed.
        for n in 1..=7 {
            std::fs::write(inbox.join(format!("clip{n}.mp4")), b"not really a video").unwrap();
        }
        let said: Arc<Mutex<Vec<u32>>> = Arc::default();
        let again = launch_with(dir.path(), &inbox, true, piles(&said));
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(again.status().waiting, 7, "{:?}", again.status());
        // The shell is told once, so it can say so when there is no window.
        assert_eq!(*said.lock().unwrap(), [7]);

        // Skipped: they are never sent, even once they have settled.
        again.decide(false);
        assert_eq!(again.status().waiting, 0);
        tokio::time::sleep(Duration::from_secs(5)).await;
        let status = again.status();
        assert_eq!((status.in_progress, status.done, status.failed), (0, 0, 0), "{status:?}");
        assert_eq!(*said.lock().unwrap(), [7], "later scans say nothing more");

        // A third launch doesn't ask about them again.
        let third = launch(dir.path(), &inbox);
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(third.status().waiting, 0);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_few_clips_that_arrived_while_closed_are_not_asked_about() {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        std::fs::create_dir_all(&inbox).unwrap();
        drop(launch(dir.path(), &inbox));
        tokio::time::sleep(Duration::from_millis(300)).await;
        for n in 1..=PILE {
            std::fs::write(inbox.join(format!("clip{n}.mp4")), b"x").unwrap();
        }
        let said: Arc<Mutex<Vec<u32>>> = Arc::default();
        let again = launch_with(dir.path(), &inbox, true, piles(&said));
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(again.status().waiting, 0);
        assert!(said.lock().unwrap().is_empty());
    }

    /// A watch over a folder that held `old` videos before it began, once its
    /// first scan is over: the watcher, what it handed over and what the bin got.
    struct Started {
        dir: tempfile::TempDir,
        engine: Engine,
        watcher: Watcher,
        handed: Arc<Mutex<Vec<Arrival>>>,
        binned: Arc<Mutex<Vec<PathBuf>>>,
    }

    async fn started(old: usize, compress: bool) -> Started {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        std::fs::create_dir_all(&inbox).unwrap();
        for n in 1..=old {
            std::fs::write(inbox.join(format!("old{n}.mp4")), b"not really a video").unwrap();
        }
        let binned: Arc<Mutex<Vec<PathBuf>>> = Arc::default();
        let bin = binned.clone();
        let to_bin = Box::new(move |file: &Path| {
            bin.lock().unwrap().push(file.to_path_buf());
            Ok(())
        });
        let (data, work) = (dir.path().join("data"), dir.path().join("work"));
        let engine = Engine::with_bin(&data, &work, Vec::new(), Arc::new(|_| {}), to_bin);
        engine
            .settings()
            .update(|s| {
                s.watch.enabled = true;
                s.watch.folder = Some(inbox);
                s.watch.compress = compress;
                s.watch.originals = Originals::Delete;
                s.watch.stable_seconds = 2;
                s.watch.poll_seconds = 2;
            })
            .unwrap();
        let handed: Arc<Mutex<Vec<Arrival>>> = Arc::default();
        let watcher = relaunched(&engine, &data, &handed);
        tokio::time::sleep(Duration::from_millis(300)).await;
        Started { dir, engine, watcher, handed, binned }
    }

    fn relaunched(engine: &Engine, data: &Path, handed: &Arc<Mutex<Vec<Arrival>>>) -> Watcher {
        let handed = handed.clone();
        let watcher = Watcher::new(engine.clone(), data, Arc::new(move |a| handed.lock().unwrap().push(a)));
        watcher.reload();
        watcher
    }

    impl Started {
        /// Changes the watch's settings as Settings does, and waits for the
        /// scan that follows.
        async fn change(&self, change: impl FnOnce(&mut WatchSettings)) {
            self.engine.settings().update(|s| change(&mut s.watch)).unwrap();
            self.watcher.reload();
            tokio::time::sleep(Duration::from_millis(300)).await;
        }

        async fn existing(&self, existing: Existing) {
            self.change(|w| w.existing = existing).await;
        }

        /// Closes Sub20 and starts it again.
        async fn restart(self) -> Started {
            let watcher = relaunched(&self.engine, &self.dir.path().join("data"), &self.handed);
            tokio::time::sleep(Duration::from_millis(300)).await;
            Started { watcher, ..self }
        }

        /// Clips waiting for an answer, being compressed, and finished with.
        fn counts(&self) -> (u32, u32, u32) {
            let status = self.watcher.status();
            (status.waiting, status.in_progress, status.done + status.failed)
        }
    }

    /// Long enough for clips to settle and be handed over.
    async fn several_scans() {
        tokio::time::sleep(Duration::from_secs(5)).await;
    }

    /// Without FFmpeg a clip fails for a reason that passes, and is tried again.
    fn no_ffmpeg() -> bool {
        let none = crate::ffmpeg::Tools::locate(None, &[]).is_err();
        if none {
            eprintln!("skipped: FFmpeg is not installed");
        }
        none
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn compress_those_too_asks_before_it_starts_and_does_each_once() {
        if no_ffmpeg() {
            return;
        }
        let s = started(7, true).await;
        assert_eq!(s.counts(), (0, 0, 0), "skipped by the first scan");
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (7, 0, 0));
        assert_eq!(*s.handed.lock().unwrap(), [Arrival::Pile(7)]);

        // Nothing starts, and nothing is deleted, however long the answer
        // takes and whatever else is changed meanwhile.
        several_scans().await;
        s.change(|w| w.notify = false).await;
        several_scans().await;
        assert_eq!(s.counts(), (7, 0, 0));
        assert_eq!(*s.handed.lock().unwrap(), [Arrival::Pile(7)], "said once");
        assert!(s.binned.lock().unwrap().is_empty());

        s.watcher.decide(true);
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 7), "each was tried (none is a real video)");

        // Those are finished with: choosing it again brings none back.
        s.existing(Existing::NewOnly).await;
        s.existing(Existing::ProcessExisting).await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 7));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_answer_about_what_was_there_is_for_good_and_waits_for_the_next_start() {
        // However few: the watch can't tell them from clips somebody said to skip.
        let s = started(2, true).await;
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (2, 0, 0));

        // Sub20 closes without an answer: asked again at the next start.
        let data = s.dir.path().join("data");
        s.watcher.pause();
        let again = Started { watcher: relaunched(&s.engine, &data, &s.handed), ..s };
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(again.counts(), (2, 0, 0));

        again.watcher.decide(false);
        several_scans().await;
        again.existing(Existing::NewOnly).await;
        again.existing(Existing::ProcessExisting).await;
        several_scans().await;
        assert_eq!(again.counts(), (0, 0, 0), "skipped is for good");
        again.watcher.pause();
        let third = Started { watcher: relaunched(&again.engine, &data, &again.handed), ..again };
        several_scans().await;
        assert_eq!(third.counts(), (0, 0, 0));
        assert!(third.binned.lock().unwrap().is_empty());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn skip_again_hands_over_nothing_more_and_forgets_nothing() {
        if no_ffmpeg() {
            return;
        }
        let s = started(7, true).await;
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (7, 0, 0));
        s.existing(Existing::NewOnly).await;
        assert_eq!(s.counts(), (0, 0, 0), "the question goes with the choice");

        // Even after a yes, for what hasn't started.
        s.existing(Existing::ProcessExisting).await;
        s.watcher.decide(true);
        s.existing(Existing::NewOnly).await;
        std::fs::write(s.dir.path().join("inbox/new.mp4"), b"not really a video").unwrap();
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 1), "only the new one");

        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (7, 0, 1), "still known, and asked about again");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn put_those_on_the_bench_too_hands_them_over_once() {
        let s = started(7, false).await;
        // Before they have settled, the watch is set to compress: now it asks.
        s.existing(Existing::ProcessExisting).await;
        s.change(|w| w.compress = true).await;
        several_scans().await;
        assert_eq!(s.counts(), (7, 0, 0));
        s.handed.lock().unwrap().clear();

        // Back to the bench, which has no question.
        s.change(|w| w.compress = false).await;
        assert_eq!(s.counts(), (0, 0, 0));
        several_scans().await;
        s.existing(Existing::NewOnly).await;
        s.existing(Existing::ProcessExisting).await;
        several_scans().await;
        let handed = s.handed.lock().unwrap().clone();
        let [Arrival::Bench(paths)] = handed.as_slice() else { panic!("{handed:?}") };
        assert_eq!(paths.len(), 7);
        // On the bench they are finished with for a compressing watch too.
        s.change(|w| w.compress = true).await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pile_is_still_asked_about_after_the_watch_was_off_or_had_a_problem() {
        let s = started(0, true).await;
        s.change(|w| w.enabled = false).await;
        for n in 1..=7 {
            std::fs::write(s.dir.path().join(format!("inbox/clip{n}.mp4")), b"not really a video").unwrap();
        }
        s.change(|w| w.enabled = true).await;
        assert_eq!(s.counts(), (7, 0, 0), "they arrived while nobody was looking");
        s.change(|w| w.enabled = false).await;
        s.change(|w| w.enabled = true).await;
        several_scans().await;
        assert_eq!(s.counts(), (7, 0, 0), "off and on isn't an answer");
        // No results folder yet, saved twice, then the old choice again.
        s.change(|w| w.output_mode = OutputMode::Folder).await;
        assert!(s.watcher.status().problem.is_some());
        s.change(|w| w.notify = false).await;
        s.change(|w| w.output_mode = OutputMode::SameFolder).await;
        several_scans().await;
        assert_eq!(s.counts(), (7, 0, 0));
        assert!(s.binned.lock().unwrap().is_empty());

        // Another folder that isn't there, then the old one again.
        let (inbox, gone) = (s.dir.path().join("inbox"), s.dir.path().join("gone"));
        s.change(|w| w.folder = Some(gone)).await;
        s.change(|w| w.folder = Some(inbox)).await;
        several_scans().await;
        assert_eq!(s.counts(), (7, 0, 0));

        // Canceled ones are left alone until the next start, so no question.
        s.change(|w| w.enabled = false).await;
        for n in 1..=7 {
            let clip = s.dir.path().join("inbox").join(format!("clip{n}.mp4"));
            let print = fingerprint(&clip).unwrap();
            s.watcher.shared.canceled.lock().unwrap().insert(key(&clip), print);
        }
        s.change(|w| w.enabled = true).await;
        assert_eq!(s.counts(), (0, 0, 0));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_yes_ends_with_cancel_all() {
        if no_ffmpeg() {
            return;
        }
        let s = started(7, true).await;
        s.existing(Existing::ProcessExisting).await;
        s.watcher.decide(true);
        // One or two of them fail (none is a real video) before the cancel.
        let canceled = || s.watcher.shared.canceled.lock().unwrap().len() as u32;
        let deadline = Instant::now() + Duration::from_secs(20);
        while canceled() + s.counts().2 < 7 && Instant::now() < deadline {
            s.engine.cancel_all();
            tokio::time::sleep(Duration::from_millis(1)).await;
        }
        let left = canceled();
        assert!(left > 0);
        s.watcher.pause();
        s.watcher.resume();
        several_scans().await;
        assert_eq!(s.counts(), (left, 0, 7 - left), "asked again");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_few_in_a_new_folder_can_still_be_skipped() {
        let s = started(0, true).await;
        let other = s.dir.path().join("other");
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(other.join("old.mp4"), b"not really a video").unwrap();
        s.change(|w| (w.folder, w.existing) = (Some(other), Existing::ProcessExisting)).await;
        s.existing(Existing::NewOnly).await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0));
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (1, 0, 0), "still known");

        // Asked about with new ones after a pause, then skipped: the new ones are left.
        let third = s.dir.path().join("third");
        std::fs::create_dir_all(&third).unwrap();
        std::fs::write(third.join("old.mp4"), b"not really a video").unwrap();
        s.change(|w| w.folder = Some(third.clone())).await;
        s.watcher.pause();
        for n in 1..=PILE {
            std::fs::write(third.join(format!("new{n}.mp4")), b"not really a video").unwrap();
        }
        s.watcher.resume();
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(s.counts(), (PILE as u32 + 1, 0, 0));
        s.existing(Existing::NewOnly).await;
        assert_eq!(s.counts(), (PILE as u32, 0, 0));
    }

    fn put(folder: &Path, names: &[&str]) {
        std::fs::create_dir_all(folder).unwrap();
        for name in names {
            std::fs::write(folder.join(name), b"not really a video").unwrap();
        }
    }

    /// Subfolders switched on while the watch is `how`, with three videos in one.
    async fn subfolders_switched_on(how: &str) {
        let s = started(0, true).await;
        let (inbox, away) = (s.dir.path().join("inbox"), s.dir.path().join("away"));
        let game = inbox.join("game");
        put(&game, &["old1.mp4", "old2.mp4", "old3.mp4"]);
        let s = if how == "after a restart" { s.restart().await } else { s };
        // New, and not settled by the switch. What is unknown at a start
        // before the next look counts as already there, though.
        let closed = how == "away, then closed";
        if !closed {
            put(&inbox, &["new0.mp4"]);
        }
        match how {
            "paused" => s.watcher.pause(),
            "off" | "off and away" => s.change(|w| w.enabled = false).await,
            _ => {}
        }
        if how.contains("away") {
            std::fs::rename(&inbox, &away).unwrap();
        }
        s.change(|w| w.recursive = true).await;
        let s = match how {
            "away" => {
                std::fs::rename(&away, &inbox).unwrap();
                s.change(|_| {}).await;
                s
            }
            "off and away" => {
                std::fs::rename(&away, &inbox).unwrap();
                s.change(|w| w.enabled = true).await;
                s
            }
            "away, then closed" => {
                std::fs::rename(&away, &inbox).unwrap();
                s.restart().await
            }
            _ => s,
        };
        // Saved after the switch, so new, wherever they are.
        put(&game, &["new1.mp4"]);
        put(&inbox, &["new2.mp4"]);
        match how {
            "paused" => s.watcher.resume(),
            "off" => s.change(|w| w.enabled = true).await,
            _ => {}
        }
        several_scans().await;
        several_scans().await;
        let new = if closed { 2 } else { 3 };
        assert_eq!(s.counts(), (0, 0, new), "{how}: the new ones, and none that was there");
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (3, 0, new), "{how}: the old ones are asked about");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn videos_in_subfolders_switched_on_later_are_already_there() {
        if no_ffmpeg() {
            return;
        }
        tokio::join!(
            subfolders_switched_on("running"),
            subfolders_switched_on("after a restart"),
            subfolders_switched_on("off and away"),
            subfolders_switched_on("paused"),
            subfolders_switched_on("off"),
            subfolders_switched_on("away"),
            subfolders_switched_on("away, then closed"),
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn subfolders_with_a_pile_are_asked_about_or_benched_once() {
        let names = ["1.mp4", "2.mp4", "3.mp4", "4.mp4", "5.mp4", "6.mp4"];
        for compress in [true, false] {
            let s = started(0, compress).await;
            s.existing(Existing::ProcessExisting).await;
            put(&s.dir.path().join("inbox").join("game"), &names);
            s.change(|w| w.recursive = true).await;
            several_scans().await;
            if compress {
                assert_eq!(s.counts(), (6, 0, 0));
                assert!(s.binned.lock().unwrap().is_empty());
                continue;
            }
            s.change(|w| w.recursive = false).await;
            s.change(|w| w.recursive = true).await;
            several_scans().await;
            let handed = s.handed.lock().unwrap().clone();
            let [Arrival::Bench(paths)] = handed.as_slice() else { panic!("{handed:?}") };
            assert_eq!(paths.len(), 6);
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn subfolders_off_and_on_again_start_nothing_that_came_meanwhile() {
        if no_ffmpeg() {
            return;
        }
        let s = started(0, true).await;
        let game = s.dir.path().join("inbox").join("game");
        s.change(|w| w.recursive = true).await;
        put(&game, &["seen.mp4"]);
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 1));
        s.change(|w| w.recursive = false).await;
        put(&game, &["unseen1.mp4", "unseen2.mp4"]);
        s.change(|w| w.recursive = true).await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 1));
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (2, 0, 1), "and not the one done before");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_few_let_in_before_are_asked_about_with_the_rest() {
        let s = started(0, true).await;
        s.existing(Existing::ProcessExisting).await;
        let game = s.dir.path().join("inbox").join("game");
        put(&game, &["1.mp4", "2.mp4", "3.mp4", "4.mp4", "5.mp4"]);
        s.change(|w| w.recursive = true).await;
        s.change(|w| w.recursive = false).await;
        put(&game, &["6.mp4", "7.mp4"]);
        s.change(|w| w.recursive = true).await;
        several_scans().await;
        assert_eq!(s.counts(), (7, 0, 0));
        assert!(s.binned.lock().unwrap().is_empty());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_question_about_subfolders_outlives_switching_them_off_and_on() {
        if no_ffmpeg() {
            return;
        }
        let s = started(0, true).await;
        s.change(|w| w.recursive = true).await;
        s.watcher.pause();
        let game = s.dir.path().join("inbox").join("game");
        put(&game, &["1.mp4", "2.mp4", "3.mp4", "4.mp4", "5.mp4", "6.mp4"]);
        s.watcher.resume();
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(s.counts(), (6, 0, 0));
        s.change(|w| w.recursive = false).await;
        s.change(|w| w.recursive = true).await;
        assert_eq!(s.counts(), (6, 0, 0));
        s.watcher.decide(true);
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 6), "a yes still counts");
    }

    /// The results folder set to `results` while the watched one is away.
    async fn results_moved_while_away(recursive: bool, results: &str) {
        let s = started(0, true).await;
        s.change(|w| w.recursive = recursive).await;
        let (inbox, away) = (s.dir.path().join("inbox"), s.dir.path().join("away"));
        std::fs::rename(&inbox, &away).unwrap();
        let folder = Some(s.dir.path().join(results));
        s.change(|w| (w.output_mode, w.output_folder) = (OutputMode::Folder, folder)).await;
        std::fs::rename(&away, &inbox).unwrap();
        put(&inbox, &["new.mp4"]);
        let s = s.restart().await;
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 1), "subfolders {recursive}, results in {results}");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_results_folder_that_hides_nothing_leaves_out_no_new_clip() {
        if no_ffmpeg() {
            return;
        }
        tokio::join!(
            results_moved_while_away(false, "inbox/small"),
            results_moved_while_away(true, "elsewhere"),
            results_moved_while_away(true, "inbox"),
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_folder_chosen_again_after_a_restart_is_looked_at_afresh() {
        let s = started(0, true).await;
        let (inbox, away) = (s.dir.path().join("inbox"), s.dir.path().join("away"));
        put(&inbox.join("game"), &["old1.mp4", "old2.mp4", "old3.mp4"]);
        let nowhere = Some(s.dir.path().join("nowhere"));
        s.change(|w| (w.folder, w.recursive) = (nowhere, true)).await;
        let s = s.restart().await;
        std::fs::rename(&inbox, &away).unwrap();
        s.change(|w| w.folder = Some(inbox.clone())).await;
        std::fs::rename(&away, &inbox).unwrap();
        let s = s.restart().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_results_folder_no_longer_left_out_starts_nothing() {
        let s = started(0, true).await;
        let results = s.dir.path().join("inbox").join("small");
        put(&results, &["clip-20mb.mp4", "renamed.mp4", "mine.mp4"]);
        let result = crate::job::JobResult {
            output: results.join("renamed.mp4"),
            size_bytes: b"not really a video".len() as u64,
            original_bytes: 1,
            duration: 1.0,
            short_of: None,
            stopped: None,
            width: 2,
            height: 2,
            video_kbps: 1,
            audio_kbps: 0,
            encoder: "libx264".into(),
            hardware: false,
            fell_back_from: None,
            attempts: 1,
            elapsed_seconds: 1.0,
            target_mb: None,
            replaced_original: false,
        };
        let input = s.dir.path().join("clip.mp4");
        // Replaced twice, so in the history twice.
        let size = result.size_bytes;
        for (id, name, size_bytes) in
            [("1", "renamed.mp4", size + 1), ("2", "renamed.mp4", size), ("3", "renamed-2.mp4", size)]
        {
            let made = history::Entry {
                id: id.into(),
                finished_at: history::now(),
                input: input.clone(),
                trimmed: false,
                origin: Origin::Manual,
                result: crate::job::JobResult { output: results.join(name), size_bytes, ..result.clone() },
            };
            s.engine.history().add(made).unwrap();
        }
        let there = Some(results.clone());
        s.change(|w| (w.recursive, w.output_mode, w.output_folder) = (true, OutputMode::Folder, there)).await;
        put(&results, &["later.mp4"]);
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0), "left out");
        // Something else took a result's name.
        std::fs::write(results.join("renamed-2.mp4"), b"another video").unwrap();
        let elsewhere = Some(s.dir.path().join("elsewhere"));
        for (mode, folder) in [(OutputMode::SameFolder, Some(results)), (OutputMode::Folder, elsewhere)] {
            s.change(|w| (w.output_mode, w.output_folder) = (mode, folder)).await;
            several_scans().await;
            assert_eq!(s.counts(), (0, 0, 0));
        }
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (3, 0, 0), "mine, later and renamed-2 aren't Sub20's own");

        // All in the format that 0.9 has always written.
        let saved = std::fs::read_to_string(s.dir.path().join("data").join("watch.json")).unwrap();
        let saved: serde_json::Map<String, serde_json::Value> = serde_json::from_str(&saved).unwrap();
        let mut keys: Vec<_> = saved.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(keys, ["baselined", "files", "folder"]);
    }

    /// Seven new clips held, and the watched folder out of reach. Returns
    /// where it is meanwhile.
    async fn a_pile_out_of_reach(s: &Started) -> (PathBuf, PathBuf) {
        let (inbox, away) = (s.dir.path().join("inbox"), s.dir.path().join("away"));
        s.watcher.pause();
        put(&inbox, &["1.mp4", "2.mp4", "3.mp4", "4.mp4", "5.mp4", "6.mp4", "7.mp4"]);
        s.watcher.resume();
        tokio::time::sleep(Duration::from_millis(300)).await;
        // Still being saved when the question came: until it is closed, the
        // folder's listing may give its old size.
        let mut saving = std::fs::OpenOptions::new().append(true).open(inbox.join("7.mp4")).unwrap();
        std::io::Write::write_all(&mut saving, b", but longer").unwrap();
        tokio::time::sleep(Duration::from_millis(4500)).await;
        drop(saving);
        std::fs::rename(&inbox, &away).unwrap();
        (inbox, away)
    }

    async fn skipped_out_of_reach(then: &str) {
        let s = started(0, true).await;
        let (inbox, away) = a_pile_out_of_reach(&s).await;
        assert_eq!(s.counts(), (7, 0, 0), "{then}");
        s.watcher.decide(false);
        assert_eq!(s.counts(), (0, 0, 0), "{then}: answered");
        let s = match then {
            "back after a restart" => s.restart().await,
            "back after a change" => {
                s.change(|w| w.originals = Originals::Move).await;
                s.change(|w| w.originals = Originals::Delete).await;
                s
            }
            _ => s,
        };
        std::fs::rename(&away, &inbox).unwrap();
        // Too few to be asked about at a start.
        for name in ["1.mp4", "2.mp4", "3.mp4"] {
            std::fs::remove_file(inbox.join(name)).unwrap();
        }
        let s = match then {
            "back" => s,
            "back, then a restart" => s.restart().await,
            // It stopped looking when it found no folder.
            _ => {
                s.watcher.reload();
                s
            }
        };
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0), "{then}: skipped for good");
        s.existing(Existing::ProcessExisting).await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0), "{then}: and not already there either");
        assert!(s.binned.lock().unwrap().is_empty(), "{then}");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pile_skipped_out_of_reach_stays_skipped_when_back() {
        skipped_out_of_reach("back").await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pile_skipped_out_of_reach_stays_skipped_after_a_restart() {
        skipped_out_of_reach("back, then a restart").await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pile_skipped_out_of_reach_stays_skipped_after_a_restart_out_of_reach() {
        skipped_out_of_reach("back after a restart").await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pile_skipped_out_of_reach_stays_skipped_after_a_change() {
        skipped_out_of_reach("back after a change").await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_yes_while_the_folder_is_away_starts_only_the_new_ones() {
        if no_ffmpeg() {
            return;
        }
        let s = started(2, true).await;
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (2, 0, 0));
        let (inbox, away) = a_pile_out_of_reach(&s).await;
        assert_eq!(s.counts(), (9, 0, 0));
        s.watcher.decide(true);
        std::fs::rename(&away, &inbox).unwrap();
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (2, 0, 7), "what was already there is asked about again");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn what_was_there_leaves_the_question_while_the_folder_is_away() {
        let s = started(2, true).await;
        s.existing(Existing::ProcessExisting).await;
        let (inbox, away) = a_pile_out_of_reach(&s).await;
        s.existing(Existing::NewOnly).await;
        assert_eq!(s.counts(), (7, 0, 0));
        s.watcher.decide(false);
        std::fs::rename(&away, &inbox).unwrap();
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (2, 0, 0), "the answer wasn't about them");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_few_let_in_can_be_skipped_while_the_folder_is_away() {
        let s = started(0, true).await;
        s.existing(Existing::ProcessExisting).await;
        let (inbox, away) = (s.dir.path().join("inbox"), s.dir.path().join("away"));
        put(&inbox.join("game"), &["1.mp4", "2.mp4", "3.mp4"]);
        s.change(|w| w.recursive = true).await;
        std::fs::rename(&inbox, &away).unwrap();
        s.existing(Existing::NewOnly).await;
        std::fs::rename(&away, &inbox).unwrap();
        s.watcher.reload();
        several_scans().await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0));
        s.existing(Existing::ProcessExisting).await;
        assert_eq!(s.counts(), (3, 0, 0), "still known");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_folder_chosen_with_a_pile_in_it_is_asked_about() {
        let s = started(0, true).await;
        let other = s.dir.path().join("other");
        std::fs::create_dir_all(&other).unwrap();
        for n in 1..=PILE + 1 {
            std::fs::write(other.join(format!("old{n}.mp4")), b"not really a video").unwrap();
        }
        s.change(|w| (w.folder, w.existing) = (Some(other), Existing::ProcessExisting)).await;
        several_scans().await;
        assert_eq!(s.counts(), (PILE as u32 + 1, 0, 0));
        s.existing(Existing::NewOnly).await;
        several_scans().await;
        assert_eq!(s.counts(), (0, 0, 0));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_paused_watch_looks_again_on_resume_and_asks_about_a_pile() {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        std::fs::create_dir_all(&inbox).unwrap();
        let said: Arc<Mutex<Vec<u32>>> = Arc::default();
        let watcher = launch_with(dir.path(), &inbox, true, piles(&said));
        tokio::time::sleep(Duration::from_millis(300)).await;

        watcher.pause();
        let status = watcher.status();
        assert!(status.paused && !status.running, "{status:?}");
        // A settings save during the pause doesn't start it again.
        watcher.reload();
        assert!(watcher.status().paused);

        // Seven clips arrive and settle while paused: nothing looks at them.
        for n in 1..=7 {
            std::fs::write(inbox.join(format!("clip{n}.mp4")), b"not really a video").unwrap();
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
        let status = watcher.status();
        assert_eq!((status.waiting, status.in_progress, status.failed), (0, 0, 0), "{status:?}");

        // On resume they are a pile, held for the question.
        watcher.resume();
        tokio::time::sleep(Duration::from_millis(300)).await;
        let status = watcher.status();
        assert!(status.running && !status.paused, "{status:?}");
        assert_eq!(status.waiting, 7, "{status:?}");
        // Told once, as at launch: resuming from the tray has no window to ask.
        assert_eq!(*said.lock().unwrap(), [7]);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_pause_ends_when_the_watch_is_switched_off() {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        std::fs::create_dir_all(&inbox).unwrap();
        let watcher = launch(dir.path(), &inbox);
        watcher.pause();
        let settings = watcher.shared.engine.settings();
        settings.update(|s| s.watch.enabled = false).unwrap();
        watcher.reload();
        assert!(!watcher.status().paused);
        settings.update(|s| s.watch.enabled = true).unwrap();
        watcher.reload();
        let status = watcher.status();
        assert!(status.running && !status.paused, "{status:?}");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_watch_with_a_problem_does_not_pause() {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        // The folder doesn't exist yet: the watch shows that problem.
        let watcher = launch(dir.path(), &inbox);
        watcher.pause();
        assert!(!watcher.status().paused);
        std::fs::create_dir_all(&inbox).unwrap();
        watcher.reload();
        let status = watcher.status();
        assert!(status.running && !status.paused, "{status:?}");
    }

    #[test]
    fn moving_originals_never_overwrites() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("clip.mp4");
        let output = dir.path().join("clip-10mb.mp4");
        std::fs::create_dir_all(dir.path().join("processed")).unwrap();
        std::fs::write(dir.path().join("processed/clip.mp4"), b"earlier").unwrap();
        std::fs::write(&source, b"original").unwrap();
        put_away(&source, &output, Originals::Move, |_: &Path| panic!("moving uses no bin")).unwrap();
        assert!(!source.exists());
        assert_eq!(std::fs::read(dir.path().join("processed/clip.mp4")).unwrap(), b"earlier");
        assert_eq!(std::fs::read(dir.path().join("processed/clip-2.mp4")).unwrap(), b"original");
    }

    #[test]
    fn originals_moved_at_once_never_take_one_name() {
        // A recursive watch with one results folder: same-named clips from
        // different subfolders finishing in the same instant.
        const AT_ONCE: usize = 8;
        for round in 0..50 {
            let dir = tempfile::tempdir().unwrap();
            let output = dir.path().join("clip-10mb.mp4");
            // Written before the threads start, so a failed write fails the test instead of leaving the others at the barrier.
            let sources: Vec<PathBuf> = (0..AT_ONCE)
                .map(|n| {
                    let folder = dir.path().join(format!("game-{n}"));
                    std::fs::create_dir_all(&folder).unwrap();
                    let source = folder.join("clip.mp4");
                    std::fs::write(&source, n.to_string()).unwrap();
                    source
                })
                .collect();
            let start = std::sync::Barrier::new(AT_ONCE);
            std::thread::scope(|scope| {
                for source in &sources {
                    let (output, start) = (&output, &start);
                    scope.spawn(move || {
                        start.wait();
                        put_away(source, output, Originals::Move, |_: &Path| panic!("moving uses no bin")).unwrap();
                    });
                }
            });
            let mut kept: Vec<String> = std::fs::read_dir(dir.path().join("processed"))
                .unwrap()
                .map(|entry| std::fs::read_to_string(entry.unwrap().path()).unwrap())
                .collect();
            kept.sort();
            assert_eq!(
                kept,
                (0..AT_ONCE).map(|n| n.to_string()).collect::<Vec<_>>(),
                "round {round}: an original was lost"
            );
        }
    }

    #[test]
    fn an_original_gone_before_it_is_moved_leaves_nothing_in_processed() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("clip.mp4");
        let moved = put_away(&source, &dir.path().join("clip-10mb.mp4"), Originals::Move, |_: &Path| {
            panic!("moving uses no bin")
        });
        assert!(moved.is_err(), "nothing to move");
        assert_eq!(std::fs::read_dir(dir.path().join("processed")).unwrap().count(), 0, "no empty file holds its name");
    }

    #[test]
    fn deleting_originals_sends_them_to_the_bin() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("clip.mp4");
        std::fs::write(&source, b"original").unwrap();
        let binned = std::sync::Mutex::new(Vec::new());
        put_away(&source, &dir.path().join("clip-10mb.mp4"), Originals::Delete, |file: &Path| {
            binned.lock().unwrap().push(file.to_path_buf());
            Ok(())
        })
        .unwrap();
        assert_eq!(*binned.lock().unwrap(), std::slice::from_ref(&source));
        assert!(source.exists(), "only the bin may take it; the fake bin kept it");
    }
}
