//! The bench as it was left (plan 7's 7.13): the clips not yet compressed,
//! with their trim, typed name and "leave out", kept in `bench.json` so they
//! are there at the next launch or when the window is built again. The
//! window saves it a moment after it changes; the shell adds to it the clips
//! the folder watch puts on the bench while there is no window.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::job::Trim;
use crate::settings::{read_json, write_atomic};

/// One clip waiting on the bench.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchClip {
    pub path: PathBuf,
    /// The kept part; `None` keeps all of it.
    #[serde(default)]
    pub trim: Option<Trim>,
    /// What to call the result, as typed.
    #[serde(default)]
    pub output_name: Option<String>,
    #[serde(default)]
    pub left_out: bool,
}

impl BenchClip {
    pub fn new(path: PathBuf) -> BenchClip {
        BenchClip { path, trim: None, output_name: None, left_out: false }
    }
}

/// What the disk says about a clip.
#[derive(Clone, Copy, PartialEq)]
enum Found {
    There,
    /// Its folder is there and the file isn't.
    Gone,
    /// Its folder isn't there, as when a USB drive or a share is away.
    Away,
}

fn look(path: &Path) -> Found {
    // The folder first: a drive that turns up between the two questions mustn't make its clip `Gone`.
    if !path.parent().is_some_and(Path::is_dir) {
        Found::Away
    } else if path.is_file() {
        Found::There
    } else {
        Found::Gone
    }
}

/// How long `load` waits for the disks, in all. Windows can take 42 s to say
/// that a share isn't there, and the window shows nothing until `load` is done.
/// shortcut: a disk that takes longer to wake counts as away, so its clips are
/// next shown when the window is opened again, and one added by hand meanwhile
/// loses its trim and name; to do better, send them to the window once the disk
/// answers.
const PATIENCE: Duration = Duration::from_secs(2);

/// The bench file, and the clips in it that `load` left out because their
/// folder is away. The window never saw those, so every save keeps them.
///
/// shortcut: a clip whose folder is gone for good stays in the file unseen; if
/// that ever matters, let the window list what is away.
pub struct Bench {
    file: PathBuf,
    /// Also held while the file is read or written, so no two calls interleave.
    away: Mutex<Vec<BenchClip>>,
}

impl Bench {
    pub fn new(file: PathBuf) -> Bench {
        Bench { file, away: Mutex::default() }
    }

    /// The saved bench for a new window, in order, each file once, without the
    /// files that are gone and those that are away. A missing or damaged file is
    /// an empty bench.
    pub fn load(&self) -> Vec<BenchClip> {
        self.load_with(look)
    }

    fn load_with(&self, look: fn(&Path) -> Found) -> Vec<BenchClip> {
        let mut away = self.away();
        let mut seen = HashSet::new();
        let clips: Vec<_> = self.read().into_iter().filter(|clip| seen.insert(clip.path.clone())).collect();

        // Each folder on a thread of its own, so one that doesn't answer holds up no other.
        let mut folders: HashMap<Option<&Path>, Vec<(usize, PathBuf)>> = HashMap::new();
        for (i, clip) in clips.iter().enumerate() {
            folders.entry(clip.path.parent()).or_default().push((i, clip.path.clone()));
        }
        let (tell, answers) = mpsc::channel();
        for paths in folders.into_values() {
            let tell = tell.clone();
            std::thread::spawn(move || paths.iter().all(|(i, path)| tell.send((*i, look(path))).is_ok()));
        }
        drop(tell);
        let mut found = vec![Found::Away; clips.len()];
        let end = Instant::now() + PATIENCE;
        while let Ok((i, answer)) = answers.recv_timeout(end.saturating_duration_since(Instant::now())) {
            found[i] = answer;
        }

        away.clear();
        let mut there = Vec::new();
        for (clip, found) in clips.into_iter().zip(found) {
            match found {
                Found::There => there.push(clip),
                Found::Away => away.push(clip),
                Found::Gone => {}
            }
        }
        there
    }

    /// Replaces the saved bench with the window's, and keeps what is away at the
    /// end. Asks the disk about no clip, since that can take long.
    pub fn save(&self, clips: &[BenchClip]) -> Result<()> {
        let mut away = self.away();
        // One the window has after all is the window's from here on, also when it takes it off.
        away.retain(|kept| clips.iter().all(|clip| clip.path != kept.path));
        self.write(&[clips, &away].concat())
    }

    /// Adds clips to the end of the saved bench, whole and untrimmed, leaving
    /// out any already on it.
    pub fn add(&self, paths: &[PathBuf]) -> Result<()> {
        let _turn = self.away();
        let mut clips = self.read();
        for path in paths {
            if !clips.iter().any(|clip| &clip.path == path) {
                clips.push(BenchClip::new(path.clone()));
            }
        }
        self.write(&clips)
    }

    fn away(&self) -> MutexGuard<'_, Vec<BenchClip>> {
        self.away.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn read(&self) -> Vec<BenchClip> {
        let Ok(text) = read_json(&self.file) else { return Vec::new() };
        serde_json::from_str(&text).unwrap_or_else(|e| {
            log::warn!("the saved bench is damaged ({e}); starting empty");
            Vec::new()
        })
    }

    fn write(&self, clips: &[BenchClip]) -> Result<()> {
        let text =
            serde_json::to_string_pretty(clips).map_err(|e| Error::Json { what: "the bench".into(), source: e })?;
        write_atomic(&self.file, &text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_drops_files_that_are_gone() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        let bench = Bench::new(file.clone());
        assert!(bench.load().is_empty(), "no file is an empty bench");

        let (a, b, gone) = (dir.path().join("a.mp4"), dir.path().join("b.mp4"), dir.path().join("gone.mp4"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        let clips = vec![
            BenchClip {
                path: b.clone(),
                trim: Some(Trim { start: 1.5, end: 9.0 }),
                output_name: Some("the play".into()),
                left_out: true,
            },
            BenchClip::new(gone),
            BenchClip::new(a.clone()),
        ];
        bench.save(&clips).unwrap();
        let back = bench.load();
        assert_eq!(back, vec![clips[0].clone(), clips[2].clone()], "in order, without the missing file");

        std::fs::write(&file, "{ not json").unwrap();
        assert!(bench.load().is_empty());
    }

    #[test]
    fn adding_keeps_what_is_there_and_skips_duplicates() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        let bench = Bench::new(file.clone());
        let (a, b) = (dir.path().join("a.mp4"), dir.path().join("b.mp4"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        let trimmed = BenchClip { trim: Some(Trim { start: 2.0, end: 4.0 }), ..BenchClip::new(a.clone()) };
        bench.save(std::slice::from_ref(&trimmed)).unwrap();

        bench.add(&[a.clone(), b.clone(), b.clone()]).unwrap();
        assert_eq!(bench.load(), vec![trimmed, BenchClip::new(b)]);
    }

    #[test]
    fn reads_a_file_written_by_the_window() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        let bench = Bench::new(file.clone());
        let clip = dir.path().join("clip.mp4");
        std::fs::write(&clip, b"x").unwrap();
        let path = serde_json::to_string(&clip).unwrap();
        let text = format!(
            r#"[{{"path":{path},"trim":{{"start":1,"end":2}},"outputName":null,"leftOut":false}},{{"path":{path}}}]"#
        );
        std::fs::write(&file, text).unwrap();
        assert_eq!(bench.load(), vec![BenchClip { trim: Some(Trim { start: 1.0, end: 2.0 }), ..BenchClip::new(clip) }]);
    }

    /// A bench of one trimmed, named clip in a folder, and that folder.
    fn one_clip(dir: &Path) -> (Bench, PathBuf, BenchClip) {
        let (bench, drive) = (Bench::new(dir.join("bench.json")), dir.join("drive"));
        std::fs::create_dir(&drive).unwrap();
        let path = drive.join("clip.mp4");
        std::fs::write(&path, b"x").unwrap();
        let clip = BenchClip {
            trim: Some(Trim { start: 1.5, end: 9.0 }),
            output_name: Some("the play".into()),
            ..BenchClip::new(path)
        };
        bench.save(std::slice::from_ref(&clip)).unwrap();
        (bench, drive, clip)
    }

    /// Takes a folder away, as unplugging its drive does.
    fn unplug(drive: &Path) {
        std::fs::rename(drive, drive.with_extension("away")).unwrap();
    }

    fn plug_in(drive: &Path) {
        std::fs::rename(drive.with_extension("away"), drive).unwrap();
    }

    #[test]
    fn a_clip_whose_folder_is_away_is_kept_and_not_shown() {
        let dir = tempfile::tempdir().unwrap();
        let (bench, drive, clip) = one_clip(dir.path());
        let other = dir.path().join("other.mp4");
        std::fs::write(&other, b"x").unwrap();
        unplug(&drive);
        // Two windows, each saving after every change, and a clip from the watch with and without one.
        bench.add(std::slice::from_ref(&other)).unwrap();
        for _ in 0..2 {
            let shown = bench.load();
            assert_eq!(shown, vec![BenchClip::new(other.clone())]);
            bench.save(&shown).unwrap();
            bench.save(&[]).unwrap();
            bench.add(std::slice::from_ref(&other)).unwrap();
        }
        // Plugged in while the window is open, which still doesn't know of it.
        plug_in(&drive);
        bench.save(&[]).unwrap();
        assert_eq!(bench.load(), vec![clip], "with its trim and name");
    }

    #[test]
    fn a_clip_taken_off_stays_off() {
        // While its drive is unplugged.
        let dir = tempfile::tempdir().unwrap();
        let (bench, drive, clip) = one_clip(dir.path());
        assert_eq!(bench.load(), std::slice::from_ref(&clip));
        unplug(&drive);
        bench.save(&[]).unwrap();
        plug_in(&drive);
        assert!(bench.load().is_empty());

        // Away at the start, then plugged in, added by hand and taken off.
        bench.save(std::slice::from_ref(&clip)).unwrap();
        unplug(&drive);
        assert!(bench.load().is_empty());
        plug_in(&drive);
        bench.save(&[BenchClip::new(clip.path.clone())]).unwrap();
        bench.save(&[]).unwrap();
        assert!(bench.load().is_empty());

        // Deleted, with its folder still there.
        bench.save(std::slice::from_ref(&clip)).unwrap();
        std::fs::remove_file(&clip.path).unwrap();
        assert!(bench.load().is_empty());
        bench.save(&[]).unwrap();
        std::fs::write(&clip.path, b"x").unwrap();
        assert!(bench.load().is_empty());
    }

    /// Windows can take 42 s to say that a share isn't there.
    #[test]
    fn a_folder_that_does_not_answer_holds_up_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let (bench, _, here) = one_clip(dir.path());
        let clips: Vec<_> = ["a.mp4", "b.mp4"].map(|name| BenchClip::new(dir.path().join("silent").join(name))).into();
        bench.save(&[clips.clone(), vec![here.clone()]].concat()).unwrap();
        let silent = |path: &Path| match path.parent().is_some_and(|folder| folder.ends_with("silent")) {
            true => loop {
                std::thread::park();
            },
            false => look(path),
        };
        let began = Instant::now();
        let shown = bench.load_with(silent);
        assert_eq!(shown, vec![here.clone()], "the others are shown");
        bench.save(&shown).unwrap();
        assert!(began.elapsed() < PATIENCE * 3, "{:?}", began.elapsed());
        assert_eq!(bench.read(), [vec![here], clips].concat(), "and it is kept");
    }
}
