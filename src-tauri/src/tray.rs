//! The tray icon, on Windows only (plan 7). It is there while the watch
//! keeps going after the window closes (`WatchSettings::keep_watching`, with
//! a watch on), so closing never leaves a process nobody can see or quit.
//! A left click or Open brings the window back, built again if it was
//! closed; Pause watching stops looking at the folder until Resume or the
//! next start; once an update is found, Update to x.y.z installs it (never
//! by itself); Quit asks first while videos are compressing, as closing does.

use tauri::menu::{IsMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

const ID: &str = "sub20";

/// Shows the tray icon when `wanted`, and takes it away otherwise.
pub fn follow(app: &AppHandle, wanted: bool) {
    let shown = shown(app);
    if wanted && !shown {
        if let Err(e) = build(app) {
            log::warn!("could not add the tray icon: {e}");
        }
    } else if !wanted && shown {
        // Dropping the last handle takes the icon off the taskbar.
        drop(app.remove_tray_by_id(ID));
    }
}

/// The icon is in the tray.
pub fn shown(app: &AppHandle) -> bool {
    app.tray_by_id(ID).is_some()
}

/// What the menu and the tooltip show, read from the app's state.
struct Shown {
    paused: bool,
    /// The version an update would bring, once one is found.
    update: Option<String>,
    installing: bool,
}

fn now(app: &AppHandle) -> Shown {
    let Some(state) = app.try_state::<crate::AppState>() else {
        return Shown { paused: false, update: None, installing: false };
    };
    let update = state.update.lock().expect("update lock").as_ref().map(|u| u.version.clone());
    Shown {
        paused: state.watcher.status().paused,
        update,
        installing: state.installing.load(std::sync::atomic::Ordering::SeqCst),
    }
}

/// The menu and the tooltip follow the app's state: call after the watch is
/// paused or resumed, an update is found, or an install starts or fails.
pub fn refresh(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(ID) else { return };
    let shown = now(app);
    match menu(app, &shown) {
        Ok(menu) => drop(tray.set_menu(Some(menu))),
        Err(e) => log::warn!("could not update the tray menu: {e}"),
    }
    drop(tray.set_tooltip(Some(tooltip(shown.paused))));
}

fn tooltip(paused: bool) -> &'static str {
    if paused {
        "Sub20, watch paused"
    } else {
        "Sub20"
    }
}

/// The menu's items in order: id, label, enabled.
fn items(shown: &Shown) -> Vec<(&'static str, String, bool)> {
    let mut items = vec![("open", "Open Sub20".to_string(), true)];
    if let Some(version) = &shown.update {
        items.push(if shown.installing {
            ("update", format!("Downloading Sub20 {version}…"), false)
        } else {
            ("update", format!("Update to {version}"), true)
        });
    }
    let pause = if shown.paused { "Resume watching" } else { "Pause watching" };
    items.push(("pause", pause.to_string(), true));
    items.push(("quit", "Quit".to_string(), true));
    items
}

fn menu(app: &AppHandle, shown: &Shown) -> tauri::Result<Menu<Wry>> {
    let items = items(shown)
        .into_iter()
        .map(|(id, label, enabled)| MenuItem::with_id(app, id, label, enabled, None::<&str>))
        .collect::<tauri::Result<Vec<_>>>()?;
    let items: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item as &dyn IsMenuItem<Wry>).collect();
    Menu::with_items(app, &items)
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    let mut builder = TrayIconBuilder::with_id(ID)
        .tooltip(tooltip(now(app).paused))
        .menu(&menu(app, &now(app))?)
        // A left click opens the window; the menu is on the right button.
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => crate::show_window(app),
            // Reloading the watch spawns its scan, so it runs on the runtime.
            "pause" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move { crate::toggle_pause(&app) });
            }
            "update" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move { crate::update_from_tray(app).await });
            }
            // `ExitRequested` asks through `may_quit` while jobs run.
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // Down and Up both arrive; one click opens once.
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                crate::show_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn labels(paused: bool, update: Option<&str>, installing: bool) -> Vec<(&'static str, String, bool)> {
        items(&Shown { paused, update: update.map(str::to_string), installing })
    }

    #[test]
    fn the_menu_follows_the_watch_and_the_update() {
        let item = |id, label: &str, enabled| (id, label.to_string(), enabled);
        let plain =
            [item("open", "Open Sub20", true), item("pause", "Pause watching", true), item("quit", "Quit", true)];
        assert_eq!(labels(false, None, false), plain);
        // An install with no update found adds nothing.
        assert_eq!(labels(false, None, true), plain);
        assert_eq!(labels(true, None, false)[1], item("pause", "Resume watching", true));
        assert_eq!(
            labels(false, Some("1.0.0"), false),
            [
                item("open", "Open Sub20", true),
                item("update", "Update to 1.0.0", true),
                item("pause", "Pause watching", true),
                item("quit", "Quit", true),
            ]
        );
        // While it downloads, the item says so and can't be clicked again.
        assert_eq!(labels(true, Some("1.0.0"), true)[1], item("update", "Downloading Sub20 1.0.0…", false));
        assert_eq!(labels(true, Some("1.0.0"), true)[2], item("pause", "Resume watching", true));
        assert_eq!(tooltip(true), "Sub20, watch paused");
        assert_eq!(tooltip(false), "Sub20");
    }
}
