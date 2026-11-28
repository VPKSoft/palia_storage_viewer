//! Exports the storage items to a JSON file chosen by the user.

use serde::{Deserialize, Serialize};

/// One exported item: the display name, the total amount and whether the stacks are starred.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportItem {
    pub name: String,
    pub count: u64,
    pub starred: bool,
}

/// Writes the items as a pretty-printed JSON array to `path`.
///
/// # Returns
/// `Ok(())` on success; otherwise the error message.
pub fn write(path: &str, items: &[ExportItem]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}
