import { invoke } from "@tauri-apps/api/core";
import wikiItemsJson from "../../data/wikiItems.json";

/** One item type, star quality and ingredient value of a storage pool as returned by the `read_palia_storage` command. */
export type StorageItem = {
    pool: string;
    assetName: string;
    /** The star quality of the stacks; 0 = no star. */
    qualityStars: number;
    /** The sell value of the ingredients the stacks were made from; 0 if none. */
    ingredientValue: number;
    displayName: string;
    description: string;
    gameCategory: string;
    amount: number;
    stacks: number;
    /** `true` when the item does not take space from the storage capacity (e.g. tints and wallpapers). */
    unlimitedStorage: boolean;
};

/** Summary information of a storage pool. */
export type StoragePoolInfo = {
    name: string;
    itemCount: number;
    itemCountUnlimited: number;
    itemCapacity: number;
    entries: number;
    amountTotal: number;
    fullyLoaded: boolean;
    consistent: boolean;
};

/** The result of the `read_palia_storage` command. */
export type StorageSnapshot = {
    processFound: boolean;
    pid: number;
    processName: string;
    pools: StoragePoolInfo[];
    items: StorageItem[];
    error: string;
    elapsedMs: number;
    /** When the storage was read, in milliseconds since the Unix epoch; 0 if unknown. */
    readAt: number;
    /** `true` when the snapshot is the saved copy of an earlier read, not read from the running game. */
    cached: boolean;
};

/** An item entry of the bundled Palia Wiki (paliawiki.org) catalog (see scripts/fetch-wiki-items.mjs). */
type WikiItem = {
    name: string;
    category: string;
    group: string;
    /** The wiki sub-category paths below `category`, e.g. `[["Decor Set", "Aristocrat's Decor"], ["Chair"]]`. */
    subcategories: string[][];
    description: string;
    image: string;
};

/** A storage item combined with the wiki data, as displayed by the card view. */
export type ViewItem = {
    /** A unique key: pool + asset name + star quality, and the ingredient value when grouped by price. */
    key: string;
    pool: string;
    assetName: string;
    /** The star quality; 0 = no star. */
    qualityStars: number;
    /** The sell value of the ingredients; `null` when the items are not grouped by price. */
    ingredientValue: number | null;
    name: string;
    category: string;
    /** The wiki sub-category paths below `category`; empty if the item was not found on the wiki. */
    subcategories: string[][];
    description: string;
    amount: number;
    stacks: number;
    /** `true` when the item does not take space from the storage capacity. */
    unlimitedStorage: boolean;
    /** The wiki thumbnail URL, empty if the item was not found on the wiki. */
    image: string;
    /** The wiki page URL, empty if the item was not found on the wiki. */
    wikiUrl: string;
};

const wikiItems = wikiItemsJson as Record<string, WikiItem>;

/** Normalizes a name for matching: lowercase letters and digits only. */
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Wiki items by normalized name. When names collide after normalizing (e.g. `Egg` and `Egg...?`),
 * the shortest name wins, as it is the closest to the plain name.
 */
const wikiByName = new Map<string, WikiItem>();
for (const item of Object.values(wikiItems)) {
    const key = normalize(item.name);
    const existing = wikiByName.get(key);
    if (existing === undefined || item.name.length < existing.name.length) {
        wikiByName.set(key, item);
    }
}

/**
 * Splits CamelCase and snake_case words of the game category enum or asset name.
 * @param value The value to split, e.g. `FloorTiling`.
 * @returns The words separated with spaces, e.g. `Floor Tiling`.
 */
const splitWords = (value: string) =>
    value
        .replace(/_/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/\s+/g, " ")
        .trim();

/**
 * Creates a readable name from an asset name when the item definition was not loaded by the game.
 * @param assetName The asset name, e.g. `DA_ItemType_Decor_Camping_03_decor_picture_frame`.
 * @returns A readable name, e.g. `Decor Camping 03 decor picture frame`.
 */
const nameFromAsset = (assetName: string) => splitWords(assetName.replace(/^DA_(ItemType_)?/, ""));

const gameCategoryNames: Record<string, string> = {
    NotSpecified: "",
    Quest: "Quest Item",
    FloorTiling: "Floor",
};

/**
 * Wiki page titles of items that share their display name with other items or have no display name, by asset name.
 * The treasure chest sizes are separate wiki pages by rarity: Small = Uncommon, Medium = Rare, Large = Epic.
 */
const wikiNamesByAsset: Record<string, string> = {
    DA_ItemType_Wallpaper_Pride: "Prismatic Pride Wallpaper",
    DA_ItemType_LootCrate_Small_Neutral: "Treasure Chest (Uncommon)",
    DA_ItemType_LootCrate_Medium_Neutral: "Treasure Chest (Rare)",
    DA_ItemType_LootCrate_Large_Neutral: "Treasure Chest (Epic)",
    DA_ItemType_LootCrate_Small_Pirate: "Pirate Treasure Chest (Uncommon)",
    DA_ItemType_LootCrate_Medium_Pirate: "Pirate Treasure Chest (Rare)",
    DA_ItemType_LootCrate_Large_Pirate: "Pirate Treasure Chest (Epic)",
    DA_ItemType_LootCrate_Small_Human: "Ancient Treasure Chest (Uncommon)",
    DA_ItemType_LootCrate_Medium_Human: "Ancient Treasure Chest (Rare)",
    DA_ItemType_LootCrate_Large_Human: "Ancient Treasure Chest (Epic)",
};

/** Wiki page titles of items whose in-game display name differs from the wiki, by display name. */
const wikiNamesByDisplayName: Record<string, string> = {
    "Aristocrat's Big Art": "Aristocrat's Big Artwork",
    "Aristocrat's Mini Art": "Aristocrat's Mini Artwork",
    "Bellflowers Bathtub": "Bellflower Bathtub",
    "Festive Snowman Plush": "Snowman Plush",
    "Highland Sernuk Plush": "Highlands Sernuk Plush",
    "Jadium Storage": "Jadium Storage Chest",
    "Royal Arrows": "Royal Arrow",
    "Team Crab": "Team Crab Tint",
    "Team Frog": "Team Frog Tint",
    "Umbraan Curved Fence": "Curved Umbraan Fence",
    "Umbraan Decorative Fence": "Decorative Umbraan Fence",
    "Umbraan Double Fence": "Double Umbraan Fence",
    "Umbraan Petite Platform": "Petite Umbraan Platform",
    "Umbraan Single Fence": "Single Umbraan Fence",
    "Umbral Beadboard Wallpaper": "Umbral Beadboard",
};

/**
 * Finds the wiki entry of a storage item.
 * @param item The storage item.
 * @returns The matching wiki item or `undefined`.
 */
const findWikiItem = (item: StorageItem): WikiItem | undefined => {
    const byAsset = wikiNamesByAsset[item.assetName];
    if (byAsset !== undefined && wikiItems[byAsset]) {
        return wikiItems[byAsset];
    }
    if (item.displayName.length === 0) {
        return undefined;
    }
    const name = wikiNamesByDisplayName[item.displayName] ?? item.displayName;
    return wikiItems[name] ?? wikiByName.get(normalize(name));
};

/**
 * Combines the entries that differ only by their ingredient value.
 * @param items The storage items.
 * @returns The combined items in the first-seen order.
 */
const mergeIngredientValues = (items: StorageItem[]): StorageItem[] => {
    const merged = new Map<string, StorageItem>();
    for (const item of items) {
        const key = `${item.pool}/${item.assetName}/${item.qualityStars}`;
        const existing = merged.get(key);
        if (existing) {
            existing.amount += item.amount;
            existing.stacks += item.stacks;
        } else {
            merged.set(key, { ...item });
        }
    }
    return [...merged.values()];
};

/**
 * Combines a storage snapshot with the bundled wiki catalog.
 * @param snapshot The storage snapshot.
 * @param groupByPrice A value indicating whether stacks with different ingredient values are kept as separate items.
 * @returns The items for the card view.
 */
export const toViewItems = (snapshot: StorageSnapshot, groupByPrice: boolean): ViewItem[] =>
    (groupByPrice ? snapshot.items : mergeIngredientValues(snapshot.items)).map(item => {
        const wiki = findWikiItem(item);
        const gameCategory = gameCategoryNames[item.gameCategory] ?? splitWords(item.gameCategory);
        return {
            key: `${item.pool}/${item.assetName}/${item.qualityStars}${groupByPrice ? `/${item.ingredientValue}` : ""}`,
            pool: item.pool,
            assetName: item.assetName,
            qualityStars: item.qualityStars,
            ingredientValue: groupByPrice ? item.ingredientValue : null,
            // Items that share their display name (the treasure chest sizes) are told apart by the wiki name.
            name:
                (item.assetName in wikiNamesByAsset ? wiki?.name : undefined) ||
                item.displayName ||
                wiki?.name ||
                nameFromAsset(item.assetName),
            category: wiki?.category || gameCategory || "Unknown",
            // The wiki sub-categories are only valid below the wiki category.
            subcategories: wiki?.category ? (wiki.subcategories ?? []) : [],
            description: item.description || wiki?.description || "",
            amount: item.amount,
            stacks: item.stacks,
            // Saved snapshots from before this field existed lack it.
            unlimitedStorage: item.unlimitedStorage ?? false,
            image: wiki?.image ?? "",
            wikiUrl: wiki ? `https://paliawiki.org/-/${encodeURIComponent(wiki.name.replace(/ /g, "_"))}` : "",
        };
    });

/**
 * Reads the storage of the running Palia client.
 * @returns A promise to the storage snapshot.
 */
export const readPaliaStorage = async () => (await invoke("read_palia_storage")) as StorageSnapshot;

/**
 * Loads the storage saved by the latest complete read, available also when the Palia client is not running.
 * @returns A promise to the saved storage snapshot or `null` if no storage has been saved yet.
 */
export const loadSavedStorage = async () => (await invoke("load_saved_storage")) as StorageSnapshot | null;

/**
 * One item of the exported JSON file. The file follows the amount import format of game-item-tracker: the amounts are
 * number fields, and the field names match its *Inventory* counter and *Starred* variant.
 */
export type ExportItem = {
    name: string;
    /** The amount of normal (not starred) stacks. */
    inventory: number;
    /** The amount of starred stacks. */
    starredInventory: number;
};

/**
 * Creates the export entries of the view items: one entry per item name with the normal and starred amounts. The
 * storage and lockbox amounts are combined.
 * @param items The view items.
 * @returns The export entries sorted by name.
 */
export const toExportItems = (items: ViewItem[]): ExportItem[] => {
    const byName = new Map<string, ExportItem>();
    for (const item of items) {
        let entry = byName.get(item.name);
        if (!entry) {
            entry = { name: item.name, inventory: 0, starredInventory: 0 };
            byName.set(item.name, entry);
        }
        if (item.qualityStars > 0) {
            entry.starredInventory += item.amount;
        } else {
            entry.inventory += item.amount;
        }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
};

/**
 * Writes the export entries as a JSON array to a file.
 * @param path The file to write.
 * @param items The entries to export.
 * @returns A promise that resolves when the file has been written.
 */
export const exportStorage = async (path: string, items: ExportItem[]) => {
    await invoke("export_storage", { path, items });
};
