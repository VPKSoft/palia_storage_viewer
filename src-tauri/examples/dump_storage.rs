//! Prints the storage of the running Palia client to the console.
//!
//! `cargo run --example dump_storage` or `cargo run --example dump_storage -- --json <file>` to also
//! write the snapshot returned to the frontend as JSON.

fn main() {
    let state = tauri_app_lib::palia::PaliaState::default();
    let args: Vec<String> = std::env::args().collect();
    if let Some(path) = args
        .iter()
        .position(|a| a == "--json")
        .and_then(|i| args.get(i + 1))
    {
        let snapshot = tauri_app_lib::palia::read_storage(&state);
        let json = serde_json::to_string(&snapshot).expect("serializable snapshot");
        std::fs::write(path, json).expect("writable output file");
        println!("wrote {} items to {path}", snapshot.items.len());
        return;
    }
    for attempt in 1..=2 {
        let snapshot = tauri_app_lib::palia::read_storage(&state);
        println!(
            "attempt {attempt}: found={} pid={} {} ms error='{}'",
            snapshot.process_found, snapshot.pid, snapshot.elapsed_ms, snapshot.error
        );
        for pool in &snapshot.pools {
            println!("  {pool:?}");
        }
        if attempt == 2 {
            let mut categories = std::collections::BTreeMap::<String, usize>::new();
            for item in &snapshot.items {
                *categories.entry(item.game_category.clone()).or_default() += 1;
            }
            println!("  game categories: {categories:?}");
            let named = snapshot
                .items
                .iter()
                .filter(|i| !i.display_name.is_empty())
                .count();
            println!(
                "  items: {} ({} with a display name)",
                snapshot.items.len(),
                named
            );
            for item in snapshot.items.iter().take(15) {
                println!(
                    "    [{}] {:>6} x {} ({}) [{}] {}",
                    item.pool,
                    item.amount,
                    item.display_name,
                    item.asset_name,
                    item.game_category,
                    item.description
                );
            }
            for pool in ["Primary", "Lockbox"] {
                let sum: i64 = snapshot
                    .items
                    .iter()
                    .filter(|i| i.pool == pool)
                    .map(|i| i.amount)
                    .sum();
                let unlimited: i64 = snapshot
                    .items
                    .iter()
                    .filter(|i| i.pool == pool && i.unlimited_storage)
                    .map(|i| i.amount)
                    .sum();
                let counter = snapshot
                    .pools
                    .iter()
                    .find(|p| p.name == pool)
                    .map_or(0, |p| p.item_count_unlimited);
                println!(
                    "  {pool} total amount: {sum}, not taking space: {unlimited} (game counter {counter})"
                );
            }
        }
    }
}
