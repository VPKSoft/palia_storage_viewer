//! Reads the player's storage from a running Palia client.
//!
//! Everything here is read-only: the game process is opened with read access only and its memory
//! is never modified.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
#[cfg(windows)]
use std::time::Duration;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

mod merge;
#[cfg(windows)]
pub(crate) mod process;
#[cfg(windows)]
mod unreal;

/// One item type of one star quality and ingredient value in one storage pool with its total
/// amount.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StorageItem {
    /// The pool the item is stored in (`Primary` or `Lockbox`).
    pub pool: String,
    /// The game's item asset name, e.g. `DA_ItemType_Wood_Magicwood`.
    pub asset_name: String,
    /// The star quality of the stacks (`ItemMetaData.QualityStars`); 0 = no star.
    pub quality_stars: u8,
    /// The sell value of the ingredients the stacks were made from
    /// (`ItemMetaData.SellValueOfInputs`). The game keeps stacks with different values apart.
    pub ingredient_value: i32,
    /// The in-game display name, empty if the item definition is not loaded.
    pub display_name: String,
    /// The in-game description.
    pub description: String,
    /// The game's own item category enum value name.
    pub game_category: String,
    /// The total amount of this item in the pool.
    pub amount: i64,
    /// The number of stacks (storage entries) of the item.
    pub stacks: u32,
    /// `true` when the item does not take space from the storage capacity (see
    /// [`UnlimitedStorageRule`]); the game counts these in `ItemCountUnlimited`.
    pub unlimited_storage: bool,
}

/// Summary information of a storage pool.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StoragePoolInfo {
    pub name: String,
    pub item_count: i32,
    pub item_count_unlimited: i32,
    pub item_capacity: i32,
    pub entries: u32,
    /// The sum of the item amounts read from the pool.
    pub amount_total: i64,
    /// The game's `bFullyLoadedItems_Client` flag.
    pub fully_loaded: bool,
    /// `true` when the read amounts add up to the game's own item counters; `false` means the
    /// game was updating the storage during the read and a refresh should be retried.
    pub consistent: bool,
}

impl StoragePoolInfo {
    /// Returns `true` when every item of the pool was read.
    pub fn is_complete(&self) -> bool {
        self.fully_loaded && self.consistent
    }
}

/// The result of a storage read.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StorageSnapshot {
    /// `true` if a Palia client process was found.
    pub process_found: bool,
    pub pid: u32,
    pub process_name: String,
    pub pools: Vec<StoragePoolInfo>,
    pub items: Vec<StorageItem>,
    /// A message describing why the storage could not be read, empty on success.
    pub error: String,
    pub elapsed_ms: u64,
    /// When the storage was read, in milliseconds since the Unix epoch.
    pub read_at: u64,
    /// `true` when the snapshot was loaded from the saved copy of an earlier read instead of the
    /// running game.
    pub cached: bool,
}

impl StorageSnapshot {
    /// Returns `true` when the read succeeded and got every item of the storage, so the snapshot is
    /// worth keeping as the latest known storage.
    pub fn is_complete(&self) -> bool {
        self.process_found
            && self.error.is_empty()
            && !self.pools.is_empty()
            && self.pools.iter().all(StoragePoolInfo::is_complete)
    }
}

/// The current time in milliseconds since the Unix epoch.
fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default()
}

/// What a full memory scan found; reused by later refreshes of the same process.
#[cfg(windows)]
#[derive(Clone)]
struct Session {
    pid: u32,
    module_base: u64,
    globals: unreal::Globals,
    /// Reflection type objects by name.
    types: HashMap<String, u64>,
    /// The player's StorageComponent.
    component: u64,
    /// Loaded item definition assets by asset name.
    assets: HashMap<String, u64>,
}

/// Cached scan results of the last process, so a refresh does not need to rescan memory.
#[derive(Default)]
pub struct PaliaState {
    #[cfg(windows)]
    cache: Mutex<Option<Session>>,
    #[cfg(not(windows))]
    cache: Mutex<()>,
    /// The storage returned by the latest successful [`read_storage_onto`].
    latest: Mutex<Option<StorageSnapshot>>,
}

/// Reads the storage and, if the game was updating it, keeps the latest known amounts of the items
/// that were not loaded (see [`merge::fill_incomplete_pools`]).
///
/// `load_saved` gives the storage saved by an earlier run; it is used when this run has not read
/// the storage yet.
pub fn read_storage_onto(
    state: &PaliaState,
    load_saved: impl FnOnce() -> Option<StorageSnapshot>,
) -> StorageSnapshot {
    let mut snapshot = read_storage(state);
    if !snapshot.error.is_empty() {
        return snapshot;
    }
    if let Ok(mut latest) = state.latest.lock() {
        if !snapshot.is_complete() {
            if let Some(previous) = latest.take().or_else(load_saved) {
                merge::fill_incomplete_pools(&mut snapshot, &previous);
            }
        }
        *latest = Some(snapshot.clone());
    }
    snapshot
}

/// Returns `true` for the Palia client executable names.
pub fn is_palia_process(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    name.starts_with("paliaclient") && name.ends_with("-win64-shipping.exe")
}

#[cfg(not(windows))]
pub fn read_storage(_state: &PaliaState) -> StorageSnapshot {
    let _ = &_state.cache;
    StorageSnapshot {
        error: "Reading the Palia storage is only supported on Windows.".into(),
        read_at: now_millis(),
        ..Default::default()
    }
}

#[cfg(windows)]
pub fn read_storage(state: &PaliaState) -> StorageSnapshot {
    let started = Instant::now();
    let mut snapshot = StorageSnapshot {
        read_at: now_millis(),
        ..Default::default()
    };

    let Some(info) = process::find_process(is_palia_process) else {
        snapshot.error = "The Palia client is not running.".into();
        return snapshot;
    };
    snapshot.process_found = true;
    snapshot.pid = info.pid;
    snapshot.process_name = info.exe_name;

    if let Err(error) = read_storage_from(info.pid, state, &mut snapshot) {
        snapshot.error = error;
    }
    snapshot.elapsed_ms = started.elapsed().as_millis() as u64;
    snapshot
}

/// Game type names whose reflection data is needed.
#[cfg(windows)]
const TYPES: [&str; 5] = [
    "StorageComponent",
    "StoragePool",
    "ValeriaItem",
    "ItemMetaData",
    "VAL_ItemTypeDefinitionAsset",
];

#[cfg(windows)]
struct Offsets {
    pools: Vec<(String, u64)>,
    pool_item_count: u64,
    pool_item_count_unlimited: u64,
    pool_item_capacity: u64,
    pool_fully_loaded: u64,
    pool_items: u64,
    item_size: u64,
    item_amount: u64,
    item_type: u64,
    /// `ValeriaItem.MetaData` + `ItemMetaData.QualityStars`.
    item_quality_stars: u64,
    /// `ValeriaItem.MetaData` + `ItemMetaData.SellValueOfInputs`.
    item_ingredient_value: u64,
    asset_display_name: u64,
    asset_description: u64,
    asset_category: u64,
    unlimited_storage: UnlimitedStorageRule,
    category_names: HashMap<i64, String>,
}

/// The game's `VAL_ItemTypeDefinitionAsset::IsUnlimitedInStorage`, which decides whether an item
/// takes space from the storage capacity. Rebuilt from the client's native code (the function is
/// not reflected data, so a game patch may change it): an item is unlimited when any of these
/// holds:
/// - `bUnlimitedStorageSpace` is set,
/// - `Category` is Customization, Wallpaper, FloorTiling, ExteriorWallpaper, Quest or Tint,
/// - `BagGroup` is Quest,
/// - `bCanBeDestroyed` is not set,
/// - `bIsSpecialReward` is set,
/// - `AnimalFeedConfigAsset` is set (animal treats).
///
/// The fields are resolved by name; a field missing after a patch never matches. `dump_storage`
/// compares the result with the game's own `ItemCountUnlimited` counters.
#[cfg(windows)]
struct UnlimitedStorageRule {
    /// (byte offset, mask) of `bUnlimitedStorageSpace`.
    unlimited_flag: Option<(u64, u8)>,
    category: Option<u64>,
    /// The `EItemCategory` values of the unlimited categories.
    categories: HashSet<u8>,
    bag_group: Option<u64>,
    /// The `BagGroup` value of `Quest`.
    quest_bag_group: Option<u8>,
    /// (byte offset, mask) of `bCanBeDestroyed`.
    can_be_destroyed: Option<(u64, u8)>,
    /// (byte offset, mask) of `bIsSpecialReward`.
    special_reward: Option<(u64, u8)>,
    /// The offset of the package name FName of the `AnimalFeedConfigAsset` soft object path.
    animal_feed_package: Option<u64>,
}

#[cfg(windows)]
impl UnlimitedStorageRule {
    const CATEGORIES: [&str; 6] = [
        "Customization",
        "Wallpaper",
        "FloorTiling",
        "ExteriorWallpaper",
        "Quest",
        "Tint",
    ];

    fn resolve(ue: &unreal::Unreal, asset_type: u64) -> Self {
        let property = |name: &str| ue.find_property(asset_type, name);
        let flag = |name: &str| property(name).and_then(|p| ue.bool_property_location(&p));
        let enum_values = |name: &str, wanted: &[&str]| {
            property(name).map(|p| {
                let values: HashSet<u8> = ue
                    .property_enum_names(&p)
                    .into_iter()
                    .filter(|(_, n)| wanted.contains(&n.as_str()))
                    .filter_map(|(v, _)| u8::try_from(v).ok())
                    .collect();
                (p.offset, values)
            })
        };
        let category = enum_values("Category", &Self::CATEGORIES);
        let bag_group = enum_values("BagGroup", &["Quest"]);
        Self {
            unlimited_flag: flag("bUnlimitedStorageSpace"),
            category: category.as_ref().map(|c| c.0),
            categories: category.map(|c| c.1).unwrap_or_default(),
            bag_group: bag_group.as_ref().map(|b| b.0),
            quest_bag_group: bag_group.and_then(|b| b.1.into_iter().next()),
            can_be_destroyed: flag("bCanBeDestroyed"),
            special_reward: flag("bIsSpecialReward"),
            // FSoftObjectPtr: FWeakObjectPtr (8) | PackageName FName (8) | AssetName FName (8) | ...
            animal_feed_package: property("AnimalFeedConfigAsset")
                .filter(|p| p.type_name == "SoftObjectProperty")
                .map(|p| p.offset + 8),
        }
    }

    /// Returns `true` when the item definition at `asset` does not take space from the storage.
    fn applies(&self, process: &process::Process, asset: u64) -> bool {
        let flag = |location: Option<(u64, u8)>| {
            location
                .and_then(|(offset, mask)| process.read_u8(asset + offset).map(|v| v & mask != 0))
        };
        let byte = |offset: Option<u64>| offset.and_then(|o| process.read_u8(asset + o));
        flag(self.unlimited_flag) == Some(true)
            || byte(self.category).is_some_and(|c| self.categories.contains(&c))
            || byte(self.bag_group).is_some_and(|b| Some(b) == self.quest_bag_group)
            || flag(self.can_be_destroyed) == Some(false)
            || flag(self.special_reward) == Some(true)
            || self
                .animal_feed_package
                .and_then(|o| process.read_u64(asset + o))
                .is_some_and(|name| name != 0)
    }
}

#[cfg(windows)]
fn resolve_offsets(ue: &unreal::Unreal, types: &HashMap<String, u64>) -> Result<Offsets, String> {
    let ty = |name: &str| {
        types
            .get(name)
            .copied()
            .ok_or_else(|| format!("The game type '{name}' was not found"))
    };
    let property = |owner: &str, name: &str| -> Result<unreal::Property, String> {
        ue.find_property(ty(owner)?, name)
            .ok_or_else(|| format!("The field '{owner}.{name}' was not found"))
    };

    let category = property("VAL_ItemTypeDefinitionAsset", "Category")?;
    Ok(Offsets {
        pools: vec![
            (
                "Primary".into(),
                property("StorageComponent", "PrimaryStorage")?.offset,
            ),
            (
                "Lockbox".into(),
                property("StorageComponent", "LockboxStorage")?.offset,
            ),
        ],
        pool_item_count: property("StoragePool", "ItemCount")?.offset,
        pool_item_count_unlimited: property("StoragePool", "ItemCountUnlimited")?.offset,
        pool_item_capacity: property("StoragePool", "ItemCapacity")?.offset,
        pool_fully_loaded: property("StoragePool", "bFullyLoadedItems_Client")?.offset,
        pool_items: property("StoragePool", "Items_Client")?.offset,
        item_size: ue.struct_size(ty("ValeriaItem")?).unwrap_or(0) as u64,
        item_amount: property("ValeriaItem", "Amount")?.offset,
        item_type: property("ValeriaItem", "ItemType")?.offset,
        item_quality_stars: property("ValeriaItem", "MetaData")?.offset
            + property("ItemMetaData", "QualityStars")?.offset,
        item_ingredient_value: property("ValeriaItem", "MetaData")?.offset
            + property("ItemMetaData", "SellValueOfInputs")?.offset,
        asset_display_name: property("VAL_ItemTypeDefinitionAsset", "DisplayName")?.offset,
        asset_description: property("VAL_ItemTypeDefinitionAsset", "Description")?.offset,
        asset_category: category.offset,
        unlimited_storage: UnlimitedStorageRule::resolve(ue, ty("VAL_ItemTypeDefinitionAsset")?),
        category_names: ue.property_enum_names(&category),
    })
}

#[cfg(windows)]
fn read_storage_from(
    pid: u32,
    state: &PaliaState,
    snapshot: &mut StorageSnapshot,
) -> Result<(), String> {
    let process = process::Process::open(pid)?;

    let cached = state
        .cache
        .lock()
        .ok()
        .and_then(|c| c.clone())
        .filter(|s| s.pid == pid && s.module_base == process.module_base);

    // Reuse the previous scan while it still describes the live game state.
    let mut session = None;
    if let Some(previous) = cached {
        let ue = unreal::Unreal::new(&process, previous.globals);
        let still_valid = ue.validate()
            && previous
                .types
                .iter()
                .all(|(name, &ty)| ue.object_name(ty) == *name)
            && ue.header(previous.component).is_some_and(|h| {
                !h.is_default_object() && ue.object_name(h.class) == "StorageComponent"
            });
        if still_valid {
            session = Some(previous);
        }
    }

    let session = match session {
        Some(session) => session,
        None => {
            let globals = match state.cache.lock().ok().and_then(|c| c.clone()) {
                Some(s) if s.pid == pid && s.module_base == process.module_base => s.globals,
                _ => unreal::locate_globals(&process)?,
            };
            let ue = unreal::Unreal::new(&process, globals);
            let globals = if ue.validate() {
                globals
            } else {
                unreal::locate_globals(&process)?
            };
            let ue = unreal::Unreal::new(&process, globals);
            if !ue.validate() {
                return Err(
                    "The game memory is not ready yet. Try again when the game has loaded.".into(),
                );
            }
            let session = scan(&ue, pid, process.module_base)?;
            if let Ok(mut cache) = state.cache.lock() {
                *cache = Some(session.clone());
            }
            session
        }
    };

    let ue = unreal::Unreal::new(&process, session.globals);
    let offsets = resolve_offsets(&ue, &session.types)?;
    if offsets.item_size == 0 {
        return Err("The storage item size could not be resolved".into());
    }
    let mut reader = PoolReader {
        process: &process,
        ue: &ue,
        offsets: &offsets,
        assets: &session.assets,
        asset_info: HashMap::new(),
    };

    // The game refills the item array when it syncs the storage, so an incomplete pool is read
    // again until it is complete or the attempts run out; then the fullest read is used.
    let mut pools: Vec<(StoragePoolInfo, Vec<StorageItem>)> = offsets
        .pools
        .iter()
        .map(|(name, offset)| reader.read(name, session.component + offset))
        .collect();
    for _ in 1..READ_ATTEMPTS {
        if pools.iter().all(|(info, _)| info.is_complete()) || !process.is_alive() {
            break;
        }
        std::thread::sleep(READ_RETRY_DELAY);
        // Definitions that were not loaded yet may be by now.
        reader.asset_info.clear();
        for (best, (name, offset)) in pools.iter_mut().zip(&offsets.pools) {
            if best.0.is_complete() {
                continue;
            }
            let read = reader.read(name, session.component + offset);
            if read.0.is_complete() || read.1.len() >= best.1.len() {
                *best = read;
            }
        }
    }
    for (info, items) in pools {
        snapshot.pools.push(info);
        snapshot.items.extend(items);
    }

    if !process.is_alive() {
        return Err("The Palia client exited while reading.".into());
    }
    Ok(())
}

/// How many times an incomplete pool is read before giving up.
#[cfg(windows)]
const READ_ATTEMPTS: u32 = 10;

/// The pause between the attempts, giving the game time to finish the update.
#[cfg(windows)]
const READ_RETRY_DELAY: Duration = Duration::from_millis(150);

#[cfg(windows)]
struct AssetInfo {
    display_name: String,
    description: String,
    category: String,
    unlimited_storage: bool,
}

/// Reads storage pools, remembering the item definitions between the reads.
#[cfg(windows)]
struct PoolReader<'a> {
    process: &'a process::Process,
    ue: &'a unreal::Unreal<'a>,
    offsets: &'a Offsets,
    /// Loaded item definition assets by asset name.
    assets: &'a HashMap<String, u64>,
    asset_info: HashMap<String, AssetInfo>,
}

#[cfg(windows)]
impl PoolReader<'_> {
    /// Reads the pool at the address `pool` once.
    fn read(&mut self, pool_name: &str, pool: u64) -> (StoragePoolInfo, Vec<StorageItem>) {
        let (process, ue, offsets) = (self.process, self.ue, self.offsets);
        let item_count = process
            .read_i32(pool + offsets.pool_item_count)
            .unwrap_or(0);
        let item_count_unlimited = process
            .read_i32(pool + offsets.pool_item_count_unlimited)
            .unwrap_or(0);
        let item_capacity = process
            .read_i32(pool + offsets.pool_item_capacity)
            .unwrap_or(0);
        let data = process.read_u64(pool + offsets.pool_items).unwrap_or(0);
        let count = process
            .read_i32(pool + offsets.pool_items + 8)
            .unwrap_or(0)
            .clamp(0, 200_000) as usize;

        let fully_loaded = process
            .read_u8(pool + offsets.pool_fully_loaded)
            .is_some_and(|v| v & 1 == 1);
        let mut info = StoragePoolInfo {
            name: pool_name.to_string(),
            item_count,
            item_count_unlimited,
            item_capacity,
            entries: count as u32,
            amount_total: 0,
            fully_loaded,
            consistent: item_count + item_count_unlimited == 0,
        };

        if data == 0 || count == 0 {
            return (info, Vec::new());
        }
        let item_size = offsets.item_size as usize;
        let bytes = process.read_bytes(data, count * item_size);
        // The game may have moved the array during the read, leaving something else in its place.
        let unchanged = process.read_u64(pool + offsets.pool_items) == Some(data)
            && process.read_i32(pool + offsets.pool_items + 8) == Some(count as i32);
        let Some(bytes) = bytes.filter(|_| unchanged) else {
            info.consistent = false;
            return (info, Vec::new());
        };

        // Aggregate the stacks per item type, star quality and ingredient value, preserving the
        // first-seen order.
        let mut order: Vec<(String, u8, i32)> = Vec::new();
        let mut totals: HashMap<(String, u8, i32), (i64, u32)> = HashMap::new();
        for i in 0..count {
            let item = &bytes[i * item_size..(i + 1) * item_size];
            let at = |offset: u64| offset as usize;
            let amount = i32::from_le_bytes(
                item[at(offsets.item_amount)..at(offsets.item_amount) + 4]
                    .try_into()
                    .unwrap(),
            );
            // FSoftObjectPtr: FWeakObjectPtr (8) | PackageName FName (8) | AssetName FName (8) | SubPath FString
            let soft = at(offsets.item_type);
            let weak_index = i32::from_le_bytes(item[soft..soft + 4].try_into().unwrap());
            let name_index = u32::from_le_bytes(item[soft + 0x10..soft + 0x14].try_into().unwrap());
            let name_number =
                u32::from_le_bytes(item[soft + 0x14..soft + 0x18].try_into().unwrap());
            let asset_name = ue.fname_parts(name_index, name_number);
            if asset_name.is_empty() || asset_name == "None" {
                continue;
            }

            if !self.asset_info.contains_key(&asset_name) {
                let asset = self
                    .assets
                    .get(&asset_name)
                    .copied()
                    .filter(|&o| ue.object_name(o) == asset_name)
                    .or_else(|| {
                        ue.object_by_index(weak_index)
                            .filter(|&o| ue.object_name(o) == asset_name)
                    });
                let definition = match asset {
                    Some(asset) => AssetInfo {
                        display_name: ue
                            .ftext(asset + offsets.asset_display_name)
                            .unwrap_or_default(),
                        description: ue
                            .ftext(asset + offsets.asset_description)
                            .unwrap_or_default(),
                        category: process
                            .read_u8(asset + offsets.asset_category)
                            .and_then(|v| offsets.category_names.get(&(v as i64)).cloned())
                            .unwrap_or_default(),
                        unlimited_storage: offsets.unlimited_storage.applies(process, asset),
                    },
                    None => AssetInfo {
                        display_name: String::new(),
                        description: String::new(),
                        category: String::new(),
                        unlimited_storage: false,
                    },
                };
                self.asset_info.insert(asset_name.clone(), definition);
            }

            let quality_stars = item[at(offsets.item_quality_stars)];
            let value = at(offsets.item_ingredient_value);
            let ingredient_value = i32::from_le_bytes(item[value..value + 4].try_into().unwrap());
            let key = (asset_name, quality_stars, ingredient_value);
            let entry = totals.entry(key.clone()).or_insert_with(|| {
                order.push(key);
                (0, 0)
            });
            entry.0 += amount as i64;
            entry.1 += 1;
        }

        let amount_total: i64 = totals.values().map(|(amount, _)| amount).sum();
        info.amount_total = amount_total;
        info.consistent = amount_total == (item_count as i64 + item_count_unlimited as i64);

        let mut items = Vec::with_capacity(order.len());
        for key in order {
            let (amount, stacks) = totals[&key];
            let (asset_name, quality_stars, ingredient_value) = key;
            let definition = &self.asset_info[&asset_name];
            items.push(StorageItem {
                pool: pool_name.to_string(),
                display_name: definition.display_name.trim().to_string(),
                description: definition.description.trim().to_string(),
                game_category: definition.category.clone(),
                unlimited_storage: definition.unlimited_storage,
                asset_name,
                quality_stars,
                ingredient_value,
                amount,
                stacks,
            });
        }
        (info, items)
    }
}

/// Scans the whole object array for the reflection types, the player's storage component and the
/// loaded item definitions.
#[cfg(windows)]
fn scan(ue: &unreal::Unreal, pid: u32, module_base: u64) -> Result<Session, String> {
    let wanted_types: HashSet<&str> = TYPES.iter().copied().collect();
    let mut class_names: HashMap<u64, String> = HashMap::new();
    let mut types: HashMap<String, u64> = HashMap::new();
    let mut components: Vec<u64> = Vec::new();
    let mut assets: HashMap<String, u64> = HashMap::new();

    for object in ue.all_objects() {
        let Some(header) = ue.header(object) else {
            continue;
        };
        if header.class == 0 {
            continue;
        }
        let class_name = class_names
            .entry(header.class)
            .or_insert_with(|| ue.object_name(header.class));
        match class_name.as_str() {
            "Class" | "ScriptStruct" => {
                let name = ue.fname_parts(header.name_index, header.name_number);
                if wanted_types.contains(name.as_str()) && !types.contains_key(&name) {
                    types.insert(name, object);
                }
            }
            "StorageComponent" if !header.is_default_object() => components.push(object),
            "VAL_ItemTypeDefinitionAsset" if !header.is_default_object() => {
                assets.insert(
                    ue.fname_parts(header.name_index, header.name_number),
                    object,
                );
            }
            _ => {}
        }
    }

    let offsets = resolve_offsets(ue, &types)?;
    // Several characters may exist (e.g. visitors); the local player's component is the one
    // that has storage items replicated to the client.
    let items_count_offset = offsets.pools[0].1 + offsets.pool_items + 8;
    let component = components
        .iter()
        .copied()
        .max_by_key(|&c| ue.process.read_i32(c + items_count_offset).unwrap_or(0))
        .ok_or("The player storage was not found. Load into the game world first.")?;

    Ok(Session {
        pid,
        module_base,
        globals: ue.globals,
        types,
        component,
        assets,
    })
}

/// One item definition asset loaded in the game client (diagnostics).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ItemDefinition {
    pub asset_name: String,
    pub display_name: String,
    pub game_category: String,
}

/// Lists every `VAL_ItemTypeDefinitionAsset` currently loaded in the running client.
#[cfg(windows)]
pub fn read_item_definitions() -> Result<Vec<ItemDefinition>, String> {
    let info = process::find_process(is_palia_process).ok_or("The Palia client is not running.")?;
    let process = process::Process::open(info.pid)?;
    let globals = unreal::locate_globals(&process)?;
    let ue = unreal::Unreal::new(&process, globals);
    if !ue.validate() {
        return Err("The game memory is not ready yet.".into());
    }
    let session = scan(&ue, info.pid, process.module_base)?;
    let offsets = resolve_offsets(&ue, &session.types)?;
    let mut list: Vec<ItemDefinition> = session
        .assets
        .iter()
        .map(|(name, &asset)| ItemDefinition {
            asset_name: name.clone(),
            display_name: ue
                .ftext(asset + offsets.asset_display_name)
                .unwrap_or_default()
                .trim()
                .to_string(),
            game_category: process
                .read_u8(asset + offsets.asset_category)
                .and_then(|v| offsets.category_names.get(&(v as i64)).cloned())
                .unwrap_or_default(),
        })
        .collect();
    list.sort_by(|a, b| a.asset_name.cmp(&b.asset_name));
    Ok(list)
}
