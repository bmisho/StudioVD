//! A board's compiled program (PLAN 25.4): the dialog and the read happen here; the webview
//! gets the file's text and checks it like any file.

use super::import::both_cases;
use super::ipc::{blocking, into_path};
use crate::error::{AppError, AppResult};
use crate::picked::{file_name, read_capped};
use serde::Serialize;
use std::path::Path;
use tauri::{Runtime, Window};
use tauri_plugin_dialog::DialogExt;

/// An Uno's 32 KB take about 90 KB of Intel HEX; longer than this is some other file.
const MAX_HEX_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FirmwareFile {
    /// The chosen file's name, for display.
    pub name: String,
    pub text: String,
}

fn read_firmware(path: &Path) -> AppResult<FirmwareFile> {
    let name = file_name(path);
    let text = String::from_utf8(read_capped(path, MAX_HEX_BYTES)?)
        .ok()
        .filter(|t| t.is_ascii())
        .ok_or_else(|| AppError::InvalidInput(format!("{name} is not an Intel HEX file.")))?;
    Ok(FirmwareFile { name, text })
}

/// Load program: a `.hex` through a file dialog. `None` when cancelled.
#[tauri::command]
pub async fn pick_firmware<R: Runtime>(window: Window<R>) -> AppResult<Option<FirmwareFile>> {
    let extensions = both_cases(&["hex"]);
    let filter: Vec<&str> = extensions.iter().map(String::as_str).collect();
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Choose a compiled program")
        .add_filter("Compiled programs (HEX)", &filter)
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = into_path(file)?;
    blocking(move || read_firmware(&path).map(Some)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn reads_text_and_refuses_the_rest() {
        let dir = std::env::temp_dir().join(format!("studiovd-firmware-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("dir");
        let write = |name: &str, bytes: &[u8]| {
            let path = dir.join(name);
            fs::write(&path, bytes).expect("file");
            path
        };
        let good = read_firmware(&write("blink.ino.hex", b":00000001FF\n")).expect("text");
        assert_eq!(good.name, "blink.ino.hex");
        assert_eq!(good.text, ":00000001FF\n");
        for bytes in [&[0u8, 159, 146, 150][..], "é".as_bytes()] {
            let err = read_firmware(&write("other.hex", bytes)).unwrap_err();
            assert_eq!(err.kind(), "invalidInput");
        }
        let long = vec![b':'; usize::try_from(MAX_HEX_BYTES).expect("size") + 1];
        assert!(read_firmware(&write("long.hex", &long)).is_err());
        let _ = fs::remove_dir_all(dir);
    }
}
