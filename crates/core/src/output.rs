//! Naming and placing finished files: a name the user typed, replacing the
//! original, and renaming a result afterwards.

use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use crate::error::{Error, IoContext, Result};

/// Turns what someone typed into a file name stem that works on every
/// system, or `None` when nothing usable is left. An extension matching
/// `extension` is dropped, so typing `clip.mp4` gives `clip`.
pub fn clean_name(typed: &str, extension: &str) -> Option<String> {
    let typed = typed.trim();
    let typed = typed
        .strip_suffix(&format!(".{extension}"))
        .or_else(|| typed.strip_suffix(&format!(".{}", extension.to_uppercase())))
        .unwrap_or(typed);
    let mut name: String = typed
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'))
        .collect();
    // Windows drops trailing dots and spaces, which would change the name.
    name.truncate(name.trim_end_matches(['.', ' ']).len());
    let name: String = name.trim_start().chars().take(200).collect();
    if name.is_empty() || name.chars().all(|c| c == '.') {
        return None;
    }
    // Names Windows keeps for devices, with or without an extension.
    let base = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4
            && (base.starts_with("COM") || base.starts_with("LPT"))
            && base.as_bytes()[3].is_ascii_digit());
    Some(if reserved { format!("{name}_") } else { name })
}

/// `dir/stem.ext`, or `dir/stem-2.ext` and so on when that is taken.
pub fn free_name(dir: &Path, stem: &str, extension: &str) -> PathBuf {
    let first = dir.join(format!("{stem}.{extension}"));
    if !first.exists() {
        return first;
    }
    (2..).map(|n| dir.join(format!("{stem}-{n}.{extension}"))).find(|p| !p.exists()).expect("a free name")
}

/// Held from choosing a free name until a file has taken it, so two jobs
/// finishing at once can't both pick one name and the second replace the first
/// (`rename` replaces whatever is there). The watch's `processed/` folder
/// takes it too.
// shortcut: guards this process only; another program writing the same name in that instant still loses to the rename; use a no-replace rename (renameat2, MoveFileEx without REPLACE_EXISTING) if that is ever seen.
static NAMING: Mutex<()> = Mutex::new(());

pub(crate) fn naming() -> MutexGuard<'static, ()> {
    NAMING.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Where a finished file ended up.
#[derive(Debug, PartialEq)]
pub struct Placed {
    pub path: PathBuf,
    /// The original went to the Recycle Bin and the result took its place.
    pub replaced: bool,
    /// Something worth telling the user, such as an original that could not
    /// be moved to the bin.
    pub note: Option<String>,
}

/// Moves a finished `partial` file to `dir/stem.extension`.
///
/// With `original`, the result replaces it: the result is saved first under
/// a free name, then the original goes to the bin through `to_bin`, and only
/// then does the result take the wanted name. Whatever fails, nothing is
/// lost: if the bin refuses, both files stay.
pub fn place(
    partial: &Path,
    dir: &Path,
    stem: &str,
    extension: &str,
    original: Option<&Path>,
    to_bin: impl Fn(&Path) -> io::Result<()>,
) -> Result<Placed> {
    let saved = {
        let _naming = naming();
        let saved = free_name(dir, stem, extension);
        std::fs::rename(partial, &saved).ctx(format!("could not save {}", saved.display()))?;
        saved
    };
    let Some(original) = original else {
        return Ok(Placed { path: saved, replaced: false, note: None });
    };
    if let Err(error) = to_bin(original) {
        return Ok(Placed {
            path: saved,
            replaced: false,
            note: Some(format!("The original could not be moved to the Recycle Bin ({error}), so both were kept.")),
        });
    }
    let wanted = dir.join(format!("{stem}.{extension}"));
    let _naming = naming();
    if saved != wanted && !wanted.exists() && std::fs::rename(&saved, &wanted).is_ok() {
        return Ok(Placed { path: wanted, replaced: true, note: None });
    }
    Ok(Placed { path: saved, replaced: true, note: None })
}

/// Renames a finished file within its folder, keeping its extension.
pub fn rename(path: &Path, typed: &str) -> Result<PathBuf> {
    let extension = path.extension().map(|e| e.to_string_lossy().into_owned()).unwrap_or_default();
    let stem = clean_name(typed, &extension)
        .ok_or_else(|| Error::Invalid("That name has no letters a file name can use.".into()))?;
    let dir = path.parent().ok_or_else(|| Error::Invalid("That file has no folder.".into()))?;
    let target = if extension.is_empty() { dir.join(&stem) } else { dir.join(format!("{stem}.{extension}")) };
    if target == path {
        return Ok(target);
    }
    let _naming = naming();
    // A change of case alone names the same file where the folder ignores
    // case (Windows), but another file where it doesn't (Linux).
    if target.exists() && !same_file(&target, path) {
        return Err(Error::Invalid(format!(
            "There is already a file called {} there.",
            target.file_name().unwrap_or_default().to_string_lossy()
        )));
    }
    if !path.exists() {
        return Err(Error::Invalid("That file is no longer there.".into()));
    }
    std::fs::rename(path, &target).ctx(format!("could not rename {}", path.display()))?;
    Ok(target)
}

/// Whether two paths are one file: both resolve to the same full path. On
/// Windows that path has the stored case, so `Clip.mp4` and `clip.mp4` in an
/// ordinary folder are one file; in a case-sensitive one, and on Linux, two.
/// A symlink is never the same file: renaming a link onto the file it points
/// to would replace the file with the link.
// shortcut: anything unsure says "not the same file", so the rename is refused, never an overwrite: a case-only rename where canonicalize fails, or on a Linux mount that ignores case (Linux's realpath keeps the case it is given); compare (dev, ino) on Unix if users hit it.
fn same_file(a: &Path, b: &Path) -> bool {
    !a.is_symlink()
        && !b.is_symlink()
        && matches!((std::fs::canonicalize(a), std::fs::canonicalize(b)), (Ok(a), Ok(b)) if a == b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_cleaned_for_every_system() {
        assert_eq!(clean_name("  my clip  ", "mp4").as_deref(), Some("my clip"));
        assert_eq!(clean_name("clip.mp4", "mp4").as_deref(), Some("clip"));
        assert_eq!(clean_name("clip.MP4", "mp4").as_deref(), Some("clip"));
        assert_eq!(clean_name("a/b\\c:d*e?", "mp4").as_deref(), Some("abcde"));
        assert_eq!(clean_name("trailing... ", "mp4").as_deref(), Some("trailing"));
        assert_eq!(clean_name("con", "mp4").as_deref(), Some("con_"));
        assert_eq!(clean_name("COM3", "mp4").as_deref(), Some("COM3_"));
        assert_eq!(clean_name("comet", "mp4").as_deref(), Some("comet"));
        assert_eq!(clean_name("   ", "mp4"), None);
        assert_eq!(clean_name("...", "mp4"), None);
        assert_eq!(clean_name("??", "mp4"), None);
    }

    fn bin(dir: &Path) -> impl Fn(&Path) -> io::Result<()> + '_ {
        move |file: &Path| std::fs::rename(file, dir.join(file.file_name().unwrap()))
    }

    #[test]
    fn replacing_takes_the_originals_name_and_bins_it() {
        let dir = tempfile::tempdir().unwrap();
        let trash = tempfile::tempdir().unwrap();
        let original = dir.path().join("clip.mp4");
        let partial = dir.path().join(".clip.abc.part.mp4");
        std::fs::write(&original, b"big original").unwrap();
        std::fs::write(&partial, b"small").unwrap();

        let placed = place(&partial, dir.path(), "clip", "mp4", Some(&original), bin(trash.path())).unwrap();
        assert_eq!(placed, Placed { path: original.clone(), replaced: true, note: None });
        assert_eq!(std::fs::read(&original).unwrap(), b"small");
        assert_eq!(std::fs::read(trash.path().join("clip.mp4")).unwrap(), b"big original");
        assert!(!partial.exists());
    }

    #[test]
    fn replacing_with_a_new_name_or_extension() {
        let dir = tempfile::tempdir().unwrap();
        let trash = tempfile::tempdir().unwrap();
        let original = dir.path().join("clip.mov");
        let partial = dir.path().join(".clip.abc.part.mp4");
        std::fs::write(&original, b"original").unwrap();
        std::fs::write(&partial, b"small").unwrap();

        let placed = place(&partial, dir.path(), "for discord", "mp4", Some(&original), bin(trash.path())).unwrap();
        assert_eq!(placed.path, dir.path().join("for discord.mp4"));
        assert!(placed.replaced);
        assert!(!original.exists());
    }

    #[test]
    fn a_refusing_bin_keeps_both() {
        let dir = tempfile::tempdir().unwrap();
        let original = dir.path().join("clip.mp4");
        let partial = dir.path().join(".clip.abc.part.mp4");
        std::fs::write(&original, b"original").unwrap();
        std::fs::write(&partial, b"small").unwrap();

        let refuse = |_: &Path| Err(io::Error::other("no bin here"));
        let placed = place(&partial, dir.path(), "clip", "mp4", Some(&original), refuse).unwrap();
        assert_eq!(placed.path, dir.path().join("clip-2.mp4"));
        assert!(!placed.replaced);
        assert!(placed.note.unwrap().contains("no bin here"));
        assert_eq!(std::fs::read(&original).unwrap(), b"original");
    }

    #[test]
    fn renaming_keeps_the_extension_and_refuses_to_overwrite() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("clip-20mb.mp4");
        std::fs::write(&file, b"x").unwrap();
        std::fs::write(dir.path().join("taken.mp4"), b"y").unwrap();

        let renamed = rename(&file, "for discord.mp4").unwrap();
        assert_eq!(renamed, dir.path().join("for discord.mp4"));
        assert!(renamed.exists() && !file.exists());
        assert!(rename(&renamed, "taken").unwrap_err().to_string().contains("already a file"));
        assert!(rename(&renamed, "  ").is_err());
        assert_eq!(rename(&renamed, "For Discord").unwrap(), dir.path().join("For Discord.mp4"));
    }

    /// Linux keeps `clip.mp4` and `Clip.mp4` apart: renaming one to the
    /// other's name must not replace it (code.md 4). Windows can't hold both,
    /// so there the test checks nothing; CI's Ubuntu runs it.
    #[test]
    fn a_name_differing_only_in_case_never_replaces_another_file() {
        let dir = tempfile::tempdir().unwrap();
        let result = dir.path().join("clip.mp4");
        let other = dir.path().join("Clip.mp4");
        std::fs::write(&result, b"result").unwrap();
        if other.exists() {
            // CI's Ubuntu is where this test counts: a skip there would pass unseen.
            if cfg!(target_os = "linux") {
                panic!("the temporary folder ignores case on Linux");
            }
            eprintln!("skipped: this file system ignores case");
            return;
        }
        std::fs::write(&other, b"someone else's").unwrap();
        assert!(rename(&result, "Clip").unwrap_err().to_string().contains("already a file"));
        assert_eq!(std::fs::read(&other).unwrap(), b"someone else's");
        assert_eq!(std::fs::read(&result).unwrap(), b"result");
    }

    /// A result swapped for a link to another file is never renamed onto
    /// that file, which would replace it with the link.
    #[cfg(unix)]
    #[test]
    fn a_link_is_never_renamed_onto_the_file_it_points_to() {
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real.mp4");
        let link = dir.path().join("link.mp4");
        std::fs::write(&real, b"video").unwrap();
        std::os::unix::fs::symlink(&real, &link).unwrap();
        assert!(rename(&link, "real").unwrap_err().to_string().contains("already a file"));
        assert_eq!(std::fs::read(&real).unwrap(), b"video");
    }

    #[test]
    fn results_finishing_at_once_never_take_one_name() {
        const AT_ONCE: usize = 8;
        for round in 0..50 {
            let dir = tempfile::tempdir().unwrap();
            // Written before the threads start, so a failed write fails the test instead of leaving the others at the barrier.
            let partials: Vec<PathBuf> = (0..AT_ONCE)
                .map(|n| {
                    let partial = dir.path().join(format!(".clip.{n}.part.mp4"));
                    std::fs::write(&partial, n.to_string()).unwrap();
                    partial
                })
                .collect();
            let start = std::sync::Barrier::new(AT_ONCE);
            let placed: Vec<PathBuf> = std::thread::scope(|scope| {
                let workers: Vec<_> = partials
                    .iter()
                    .map(|partial| {
                        let (dir, start) = (dir.path(), &start);
                        scope.spawn(move || {
                            start.wait();
                            place(partial, dir, "clip-20mb", "mp4", None, |_| Ok(())).unwrap().path
                        })
                    })
                    .collect();
                workers.into_iter().map(|w| w.join().unwrap()).collect()
            });
            let mut names: Vec<_> = placed.iter().collect();
            names.sort();
            names.dedup();
            assert_eq!(names.len(), AT_ONCE, "round {round}: two results took one name: {placed:?}");
            let mut kept: Vec<String> = placed.iter().map(|p| std::fs::read_to_string(p).unwrap()).collect();
            kept.sort();
            assert_eq!(kept, (0..AT_ONCE).map(|n| n.to_string()).collect::<Vec<_>>(), "round {round}");
        }
    }
}
