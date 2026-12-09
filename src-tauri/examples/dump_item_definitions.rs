//! Lists every item definition loaded in the running Palia client, to find items added by a new
//! game client.
//!
//! `cargo run --release --example dump_item_definitions -- [--json <file>] [--compare <baseline>]`
//!
//! `--json` writes the definitions (asset name, display name, game category) as JSON;
//! `--compare` prints the definitions added to and removed from an earlier dump, such as
//! `docs/item_definitions_baseline.json`. Only the definitions loaded in memory are listed, so
//! dump after loading into the game world.

#[cfg(windows)]
fn main() {
    use std::collections::{BTreeMap, BTreeSet};
    use tauri_app_lib::palia::{read_item_definitions, ItemDefinition};

    let args: Vec<String> = std::env::args().collect();
    let arg = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
    };

    let list = read_item_definitions().unwrap_or_else(|e| panic!("{e}"));
    println!("{} item definitions loaded", list.len());

    if let Some(path) = arg("--json") {
        let json = serde_json::to_string_pretty(&list).expect("serializable list");
        std::fs::write(path, json + "\n").expect("writable output file");
        println!("wrote {path}");
    }

    if let Some(path) = arg("--compare") {
        let text = std::fs::read_to_string(path).expect("readable baseline");
        let baseline: Vec<ItemDefinition> = serde_json::from_str(&text).expect("baseline JSON");
        let old: BTreeSet<&str> = baseline.iter().map(|d| d.asset_name.as_str()).collect();
        let new: BTreeMap<&str, &ItemDefinition> =
            list.iter().map(|d| (d.asset_name.as_str(), d)).collect();
        let added: Vec<_> = new.iter().filter(|(k, _)| !old.contains(*k)).collect();
        println!("\nadded ({}):", added.len());
        for (name, d) in added {
            println!("  {:<16} {:<40} {name}", d.game_category, d.display_name);
        }
        let removed: Vec<_> = baseline
            .iter()
            .filter(|d| !new.contains_key(d.asset_name.as_str()))
            .collect();
        println!("\nremoved or not loaded ({}):", removed.len());
        for d in removed {
            println!(
                "  {:<16} {:<40} {}",
                d.game_category, d.display_name, d.asset_name
            );
        }
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("Reading the Palia client is only supported on Windows.");
}
