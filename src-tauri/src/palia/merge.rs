//! Completes a partial storage read with the latest known items.

use std::collections::HashMap;

use super::{StorageItem, StorageSnapshot};

/// The game's identity of a stack within a pool: asset name, star quality and ingredient value.
type ItemKey = (String, u8, i32);

fn key(item: &StorageItem) -> ItemKey {
    (
        item.asset_name.clone(),
        item.quality_stars,
        item.ingredient_value,
    )
}

/// Fills the incomplete pools of `snapshot` from `previous`, so a read made while the game was
/// updating the storage only updates the items that were loaded.
///
/// An item that was not loaded keeps its previous amount, and so does an item with fewer stacks
/// than before, as the rest of its stacks may not have been loaded. Items that really were removed
/// therefore stay until the next complete read. The pool flags are left as they are, so the user
/// is still told that the read was incomplete.
pub(super) fn fill_incomplete_pools(snapshot: &mut StorageSnapshot, previous: &StorageSnapshot) {
    for pool in snapshot.pools.iter_mut().filter(|p| !p.is_complete()) {
        let (mut loaded, others): (Vec<_>, Vec<_>) = std::mem::take(&mut snapshot.items)
            .into_iter()
            .partition(|i| i.pool == pool.name);
        snapshot.items = others;

        // The counters are reset too when the game has just started to load the pool.
        if loaded.is_empty() {
            if let Some(known) = previous.pools.iter().find(|p| p.name == pool.name) {
                pool.item_count = known.item_count;
                pool.item_count_unlimited = known.item_count_unlimited;
                pool.item_capacity = known.item_capacity;
            }
        }

        let positions: HashMap<ItemKey, usize> = loaded
            .iter()
            .enumerate()
            .map(|(index, item)| (key(item), index))
            .collect();
        for known in previous.items.iter().filter(|i| i.pool == pool.name) {
            match positions.get(&key(known)) {
                Some(&index) if loaded[index].stacks < known.stacks => {
                    loaded[index] = known.clone();
                }
                Some(_) => {}
                None => loaded.push(known.clone()),
            }
        }
        pool.amount_total = loaded.iter().map(|i| i.amount).sum();
        snapshot.items.append(&mut loaded);
    }
}

#[cfg(test)]
mod tests {
    use super::super::StoragePoolInfo;
    use super::*;

    fn item(pool: &str, name: &str, amount: i64, stacks: u32) -> StorageItem {
        StorageItem {
            pool: pool.into(),
            asset_name: name.into(),
            amount,
            stacks,
            ..Default::default()
        }
    }

    fn pool(name: &str, item_count: i32, complete: bool) -> StoragePoolInfo {
        StoragePoolInfo {
            name: name.into(),
            item_count,
            fully_loaded: complete,
            consistent: complete,
            ..Default::default()
        }
    }

    fn snapshot(pools: Vec<StoragePoolInfo>, items: Vec<StorageItem>) -> StorageSnapshot {
        StorageSnapshot {
            process_found: true,
            pools,
            items,
            ..Default::default()
        }
    }

    fn amount(snapshot: &StorageSnapshot, pool: &str, name: &str) -> Option<i64> {
        snapshot
            .items
            .iter()
            .find(|i| i.pool == pool && i.asset_name == name)
            .map(|i| i.amount)
    }

    #[test]
    fn updates_only_the_loaded_items_of_an_incomplete_pool() {
        let previous = snapshot(
            vec![pool("Primary", 60, true), pool("Lockbox", 5, true)],
            vec![
                item("Primary", "Milk", 10, 1),
                item("Primary", "Egg", 20, 1),
                item("Primary", "Wood", 30, 2),
                item("Lockbox", "Gem", 5, 1),
            ],
        );
        let mut read = snapshot(
            vec![pool("Primary", 70, false), pool("Lockbox", 0, true)],
            vec![
                item("Primary", "Milk", 15, 1),
                item("Primary", "Wood", 12, 1),
                item("Primary", "Sugar", 7, 1),
            ],
        );
        fill_incomplete_pools(&mut read, &previous);

        assert_eq!(amount(&read, "Primary", "Milk"), Some(15));
        assert_eq!(amount(&read, "Primary", "Egg"), Some(20));
        assert_eq!(amount(&read, "Primary", "Wood"), Some(30));
        assert_eq!(amount(&read, "Primary", "Sugar"), Some(7));
        // A complete pool is taken as it is, including removed items.
        assert_eq!(amount(&read, "Lockbox", "Gem"), None);
        assert_eq!(read.items.len(), 4);
        assert_eq!(read.pools[0].amount_total, 72);
        assert_eq!(read.pools[0].item_count, 70);
        assert!(!read.is_complete());
    }

    #[test]
    fn keeps_the_known_pool_when_nothing_was_loaded() {
        let previous = snapshot(
            vec![pool("Primary", 10, true)],
            vec![item("Primary", "Milk", 10, 1)],
        );
        let mut read = snapshot(vec![pool("Primary", 0, false)], Vec::new());
        fill_incomplete_pools(&mut read, &previous);

        assert_eq!(amount(&read, "Primary", "Milk"), Some(10));
        assert_eq!(read.pools[0].item_count, 10);
        assert!(!read.is_complete());
    }
}
