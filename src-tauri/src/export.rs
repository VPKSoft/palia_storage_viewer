//! Exports the storage items to a JSON file chosen by the user.

use serde::{Deserialize, Serialize};

/// One exported item: the display name and the amounts of normal and starred stacks.
///
/// The file follows the amount import format of game-item-tracker (`docs/AMOUNT_IMPORT.md`): the amounts are number
/// fields named after its *Inventory* counter and *Starred* variant, so the import suggests the right counters.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportItem {
    pub name: String,
    pub inventory: u64,
    #[serde(rename(serialize = "starred_inventory", deserialize = "starredInventory"))]
    pub starred_inventory: u64,
}

/// Writes the items as a pretty-printed JSON array to `path`.
///
/// # Returns
/// `Ok(())` on success; otherwise the error message.
pub fn write(path: &str, items: &[ExportItem]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}
