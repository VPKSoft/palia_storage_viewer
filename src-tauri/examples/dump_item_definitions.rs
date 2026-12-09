//! Lists every item definition loaded in the running Palia client, to find items added by a new
//! game client.
//!
//! `cargo run --release --example dump_item_definitions -- [--json <file>] [--compare <baseline>] [--hide-dev]`
//!
//! `--json` writes the definitions (asset name, display name, game category) as JSON;
//! `--compare` prints the definitions added to and removed from an earlier dump, such as
//! `docs/item_definitions_baseline.json`. Only the definitions loaded in memory are listed, so
//! dump after loading into the game world.
//!
//! The dump and the baseline keep every definition. In the comparison, definitions that look like
//! development or debug content (see [`is_likely_dev`]) are listed in a separate section, or left
//! out with `--hide-dev`.

/// Whether an item definition looks like development or debug content: it has no display name,
/// its display name is an untranslated identifier (`Landscaping_Plateau_01`), or it carries a
/// marker such as `[DEV ONLY]`, `zTEMP`, `Debug`, `Test` or `TBD`. Asset names are not checked,
/// because real items use names like `..._TempSpyglass` or `Artifact_..._Fake`.
fn is_likely_dev(display_name: &str) -> bool {
    let name = display_name.trim().to_lowercase();
    if name.is_empty() || (name.contains('_') && !name.contains(char::is_whitespace)) {
        return true;
    }
    const PHRASES: [&str; 4] = ["[dev", "ztemp", "not loc'd", "not loc’d"];
    const WORDS: [&str; 6] = ["debug", "test", "tbd", "placeholder", "wip", "todo"];
    PHRASES.iter().any(|p| name.contains(p))
        || name
            .split(|c: char| !c.is_alphanumeric())
            .any(|word| WORDS.contains(&word))
}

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
        let hide_dev = args.iter().any(|a| a == "--hide-dev");
        let added: Vec<&ItemDefinition> = new
            .iter()
            .filter(|(k, _)| !old.contains(*k))
            .map(|(_, d)| *d)
            .collect();
        let removed: Vec<&ItemDefinition> = baseline
            .iter()
            .filter(|d| !new.contains_key(d.asset_name.as_str()))
            .collect();
        print_section("added", &added, hide_dev);
        print_section("removed or not loaded", &removed, hide_dev);
    }
}

/// Prints the definitions of one comparison section, the likely development content separately.
#[cfg(windows)]
fn print_section(title: &str, items: &[&tauri_app_lib::palia::ItemDefinition], hide_dev: bool) {
    let print = |d: &tauri_app_lib::palia::ItemDefinition| {
        println!(
            "  {:<16} {:<40} {}",
            d.game_category, d.display_name, d.asset_name
        );
    };
    let (dev, items): (Vec<_>, Vec<_>) = items.iter().partition(|d| is_likely_dev(&d.display_name));
    println!(
        "
{title} ({}):",
        items.len()
    );
    items.into_iter().for_each(print);
    if hide_dev {
        println!("{title}, likely dev/debug: {} hidden", dev.len());
    } else {
        println!(
            "
{title}, likely dev/debug ({}):",
            dev.len()
        );
        dev.into_iter().for_each(print);
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("Reading the Palia client is only supported on Windows.");
}
