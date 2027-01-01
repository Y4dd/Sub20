//! The bench as it was left (plan 7's 7.13): the clips not yet compressed,
//! with their trim, typed name and "leave out", kept in `bench.json` so they
//! are there at the next launch or when the window is built again. The
//! window saves it a moment after it changes; the shell adds to it the clips
//! the folder watch puts on the bench while there is no window.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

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

/// The saved bench, in order, each file once, leaving out files that are no
/// longer there. A missing or damaged file is an empty bench.
pub fn load(file: &Path) -> Vec<BenchClip> {
    let Ok(text) = read_json(file) else { return Vec::new() };
    let clips: Vec<BenchClip> = serde_json::from_str(&text).unwrap_or_else(|e| {
        log::warn!("the saved bench is damaged ({e}); starting empty");
        Vec::new()
    });
    let mut seen = HashSet::new();
    clips.into_iter().filter(|clip| clip.path.is_file() && seen.insert(clip.path.clone())).collect()
}

/// Replaces the saved bench, but keeps, at the end, each saved clip that
/// `clips` doesn't name and whose folder isn't there: `load` left it out, so
/// whoever took that list never saw it (a USB drive or a share that is away).
///
/// shortcut: only the disk as it is now is asked. A kept clip whose folder is
/// back by a later save is dropped by it if the list still doesn't name it (a
/// drive plugged in while Sub20 is open), one taken off or finished while its
/// folder is away comes back at a later start, and one whose folder is gone for
/// good stays in the file unseen; to do better, remember what `load` left out.
pub fn save(file: &Path, clips: &[BenchClip]) -> Result<()> {
    let mut clips = clips.to_vec();
    let old = read_json(file).ok().and_then(|text| serde_json::from_str::<Vec<BenchClip>>(&text).ok());
    let mut named: HashSet<PathBuf> = clips.iter().map(|clip| clip.path.clone()).collect();
    // Each folder is asked about once: a dead share can be slow to answer.
    let mut there: HashMap<PathBuf, bool> = HashMap::new();
    for clip in old.unwrap_or_default() {
        let Some(folder) = clip.path.parent() else { continue };
        if named.contains(&clip.path) || *there.entry(folder.to_path_buf()).or_insert_with(|| folder.is_dir()) {
            continue;
        }
        named.insert(clip.path.clone());
        clips.push(clip);
    }
    let text = serde_json::to_string_pretty(&clips).map_err(|e| Error::Json { what: "the bench".into(), source: e })?;
    write_atomic(file, &text)
}

/// Adds clips to the end of the saved bench, whole and untrimmed, leaving
/// out any already on it.
pub fn add(file: &Path, paths: &[PathBuf]) -> Result<()> {
    let mut clips = load(file);
    for path in paths {
        if !clips.iter().any(|clip| &clip.path == path) {
            clips.push(BenchClip::new(path.clone()));
        }
    }
    save(file, &clips)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_drops_files_that_are_gone() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        assert!(load(&file).is_empty(), "no file is an empty bench");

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
        save(&file, &clips).unwrap();
        let back = load(&file);
        assert_eq!(back, vec![clips[0].clone(), clips[2].clone()], "in order, without the missing file");

        std::fs::write(&file, "{ not json").unwrap();
        assert!(load(&file).is_empty());
    }

    #[test]
    fn adding_keeps_what_is_there_and_skips_duplicates() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        let (a, b) = (dir.path().join("a.mp4"), dir.path().join("b.mp4"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        let trimmed = BenchClip { trim: Some(Trim { start: 2.0, end: 4.0 }), ..BenchClip::new(a.clone()) };
        save(&file, std::slice::from_ref(&trimmed)).unwrap();

        add(&file, &[a.clone(), b.clone(), b.clone()]).unwrap();
        assert_eq!(load(&file), vec![trimmed, BenchClip::new(b)]);
    }

    #[test]
    fn reads_a_file_written_by_the_window() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        let clip = dir.path().join("clip.mp4");
        std::fs::write(&clip, b"x").unwrap();
        let path = serde_json::to_string(&clip).unwrap();
        let text = format!(
            r#"[{{"path":{path},"trim":{{"start":1,"end":2}},"outputName":null,"leftOut":false}},{{"path":{path}}}]"#
        );
        std::fs::write(&file, text).unwrap();
        assert_eq!(load(&file), vec![BenchClip { trim: Some(Trim { start: 1.0, end: 2.0 }), ..BenchClip::new(clip) }]);
    }

    /// A bench of one trimmed, named clip in a folder that has since gone
    /// away, as a drive does: the bench file, the folder, where it went and
    /// the clip.
    fn one_clip_away(dir: &Path) -> (PathBuf, PathBuf, PathBuf, BenchClip) {
        let (file, drive, away) = (dir.join("bench.json"), dir.join("drive"), dir.join("away"));
        std::fs::create_dir(&drive).unwrap();
        let path = drive.join("clip.mp4");
        std::fs::write(&path, b"x").unwrap();
        let clip = BenchClip {
            trim: Some(Trim { start: 1.5, end: 9.0 }),
            output_name: Some("the play".into()),
            ..BenchClip::new(path)
        };
        save(&file, std::slice::from_ref(&clip)).unwrap();
        std::fs::rename(&drive, &away).unwrap();
        assert!(load(&file).is_empty(), "a clip that can't be opened isn't shown");
        (file, drive, away, clip)
    }

    #[test]
    fn saving_keeps_a_clip_whose_folder_is_away() {
        let dir = tempfile::tempdir().unwrap();
        let (file, drive, away, clip) = one_clip_away(dir.path());
        // Twice, as the window saves after every change.
        save(&file, &load(&file)).unwrap();
        save(&file, &load(&file)).unwrap();
        std::fs::rename(&away, &drive).unwrap();
        assert_eq!(load(&file), vec![clip], "with its trim and name");
    }

    #[test]
    fn adding_keeps_a_clip_whose_folder_is_away() {
        let dir = tempfile::tempdir().unwrap();
        let (file, drive, away, clip) = one_clip_away(dir.path());
        let other = dir.path().join("other.mp4");
        std::fs::write(&other, b"x").unwrap();
        add(&file, std::slice::from_ref(&other)).unwrap();
        std::fs::rename(&away, &drive).unwrap();
        assert_eq!(load(&file), vec![BenchClip::new(other), clip]);
    }

    #[test]
    fn a_clip_taken_off_stays_off_while_its_folder_is_there() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("bench.json");
        let (there, deleted) = (dir.path().join("there.mp4"), dir.path().join("deleted.mp4"));
        std::fs::write(&there, b"x").unwrap();
        std::fs::write(&deleted, b"x").unwrap();
        save(&file, &[BenchClip::new(there), BenchClip::new(deleted.clone())]).unwrap();
        std::fs::remove_file(&deleted).unwrap();
        save(&file, &[]).unwrap();
        std::fs::write(&deleted, b"x").unwrap();
        assert!(load(&file).is_empty());
    }
}
