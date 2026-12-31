/**
 * Generates src/data/wikiItems.json from https://paliawiki.org.
 *
 * Every wiki item page uses the `ItemInfobox` template (that template is also what puts a page into
 * the sub-categories of Category:Items), so the pages embedding the template are the item list.
 * For each item the infobox `category`, `desc` and `image` fields are read and the image file is
 * resolved to a 128px thumbnail URL.
 *
 * The sub-categories come from the wiki category tree below Category:Items: for an item whose infobox
 * category is e.g. `Decor`, every (non-hidden) wiki category of the item page that is a descendant of
 * Category:Decor (at most SUBCATEGORY_DEPTH levels deep) is stored as a path, e.g.
 * `["Decor Set", "Aristocrat's Decor"]`.
 *
 * Usage: node scripts/fetch-wiki-items.mjs
 */
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://paliawiki.org/api.php";
const USER_AGENT = "palia-storage-viewer/1.0 (https://github.com/VPKSoft/palia_storage_viewer)";
const outFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "wikiItems.json");

/** The item-like infobox templates and the category used when the infobox has no `category` field. */
const INFOBOXES = {
    ItemInfobox: "",
    FurnitureInfobox: "Decor",
    FishInfobox: "Fish",
    BugInfobox: "Bug",
    CookingInfobox: "Food",
    IntermediateIngredientInfobox: "Ingredient",
    StickerInfobox: "Sticker",
    LandscapeInfobox: "Landscaping",
    RanchingInfobox: "Ranching",
    CurrencyInfobox: "Currency",
};

/** How many category levels below the item category are followed. */
const SUBCATEGORY_DEPTH = 3;

/** Wiki maintenance categories that are not item types; they and their sub-categories are skipped. */
const EXCLUDED_SUBCATEGORIES = new Set([
    "No Modification",
    "Furniture Making",
    "Uncategorized Decor",
    "Decor Catalog",
    "Super Lucky Prize",
    "Zeki's Wondrous Machine Prize",
    "Zeki's Prize Wheel Prize",
    "Event Decor",
    "Outdoor Only Decor",
    "Ceiling Decor",
    "Wall Decor",
    "Miscellaneous Decor",
]);

/** Wiki categories that are wrong for a single item; the item is not put into these sub-categories. */
const EXCLUDED_ITEM_SUBCATEGORIES = {
    "Cozy Camp Frilly Pillow": ["Plush"],
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const api = async params => {
    const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
    for (let attempt = 1; ; attempt++) {
        const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
        if (response.ok) {
            return response.json();
        }
        if (attempt >= 8) {
            throw new Error(`${response.status} ${response.statusText} for ${url}`);
        }
        // Honor Retry-After when the wiki rate-limits (429), otherwise back off progressively.
        const retryAfter = Number(response.headers.get("retry-after"));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 2000 * attempt);
    }
};

const chunks = (array, size) => {
    const result = [];
    for (let i = 0; i < array.length; i += size) {
        result.push(array.slice(i, i + size));
    }
    return result;
};

/** Lists the item pages (main namespace, no translation sub-pages). */
const listItemPages = async template => {
    const titles = [];
    let cont = {};
    for (;;) {
        const data = await api({
            action: "query",
            list: "embeddedin",
            eititle: `Template:${template}`,
            einamespace: "0",
            eilimit: "500",
            ...cont,
        });
        for (const page of data.query.embeddedin) {
            if (!page.title.includes("/")) {
                titles.push(page.title);
            }
        }
        if (!data.continue) {
            break;
        }
        cont = data.continue;
        await sleep(250);
    }
    return titles;
};

/** Runs a query and follows its continuation, merging the `categories` of the returned pages. */
const queryPageCategories = async titles => {
    const result = {};
    let cont = {};
    for (;;) {
        const data = await api({
            action: "query",
            prop: "categories",
            clshow: "!hidden",
            cllimit: "max",
            titles: titles.join("|"),
            ...cont,
        });
        for (const page of data.query.pages) {
            result[page.title] ??= [];
            for (const category of page.categories ?? []) {
                result[page.title].push(category.title.replace(/^Category:/, ""));
            }
        }
        if (!data.continue) {
            break;
        }
        cont = data.continue;
        await sleep(250);
    }
    return result;
};

const subcategoryCache = new Map();

/** Lists the direct sub-categories of a category (names without the `Category:` prefix). */
const listSubcategories = async category => {
    if (subcategoryCache.has(category)) {
        return subcategoryCache.get(category);
    }
    const names = [];
    let cont = {};
    for (;;) {
        const data = await api({
            action: "query",
            list: "categorymembers",
            cmtitle: `Category:${category}`,
            cmtype: "subcat",
            cmlimit: "500",
            ...cont,
        });
        names.push(...data.query.categorymembers.map(m => m.title.replace(/^Category:/, "")));
        if (!data.continue) {
            break;
        }
        cont = data.continue;
        await sleep(250);
    }
    subcategoryCache.set(category, names);
    await sleep(500);
    return names;
};

/**
 * Walks the category tree below a category breadth-first.
 * @returns A map from each descendant category to its shortest path below `root` (root excluded).
 */
const categoryPaths = async root => {
    const paths = new Map();
    let level = [[root, []]];
    for (let depth = 0; depth < SUBCATEGORY_DEPTH && level.length > 0; depth++) {
        const next = [];
        for (const [category, path] of level) {
            for (const sub of await listSubcategories(category)) {
                if (sub !== root && !paths.has(sub) && !EXCLUDED_SUBCATEGORIES.has(sub)) {
                    const subPath = [...path, sub];
                    paths.set(sub, subPath);
                    next.push([sub, subPath]);
                }
            }
        }
        level = next;
    }
    return paths;
};

/** Extracts the top-level `name = value` parameters of the first `{{ItemInfobox ...}}` call. */
const parseInfobox = (wikitext, template) => {
    const start = wikitext.search(new RegExp(`\\{\\{\\s*${template}\\b`, "i"));
    if (start < 0) {
        return {};
    }
    // Walk the template with brace depth so nested templates ({{costlist ...}}) stay in one value.
    let depth = 0;
    let end = start;
    for (let i = start; i < wikitext.length - 1; i++) {
        if (wikitext[i] === "{" && wikitext[i + 1] === "{") {
            depth++;
            i++;
        } else if (wikitext[i] === "}" && wikitext[i + 1] === "}") {
            depth--;
            i++;
            if (depth === 0) {
                end = i - 1;
                break;
            }
        }
    }
    const body = wikitext.slice(start + 2, end);
    const params = {};
    let current = "";
    depth = 0;
    const parts = [];
    for (let i = 0; i < body.length; i++) {
        const two = body.slice(i, i + 2);
        if (two === "{{" || two === "[[") {
            depth++;
            current += two;
            i++;
        } else if (two === "}}" || two === "]]") {
            depth--;
            current += two;
            i++;
        } else if (body[i] === "|" && depth === 0) {
            parts.push(current);
            current = "";
        } else {
            current += body[i];
        }
    }
    parts.push(current);
    for (const part of parts.slice(1)) {
        const eq = part.indexOf("=");
        if (eq > 0) {
            params[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim();
        }
    }
    return params;
};

/** Converts a wikitext fragment to plain text. */
const plain = text =>
    (text ?? "")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<\/?translate>/g, "")
        .replace(/<tvar[^>]*>([\s\S]*?)<\/tvar>/g, "$1")
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<[^>]+>/g, "")
        .replace(/\{\{\s*(?:item|LL|NPC|Quest)\s*\|([^|}]*)(?:\|([^}]*))?\}\}/gi, (_m, a, b) => b || a)
        .replace(/\{\{[^{}]*\}\}/g, "")
        .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
        .replace(/'''?/g, "")
        .replace(/\s+/g, " ")
        .trim();

const main = async () => {
    const pageTemplate = {};
    for (const template of Object.keys(INFOBOXES)) {
        for (const title of await listItemPages(template)) {
            pageTemplate[title] ??= template;
        }
    }
    const titles = Object.keys(pageTemplate);
    console.log(`Item pages: ${titles.length}`);

    const items = {};
    for (const batch of chunks(titles, 50)) {
        const data = await api({
            action: "query",
            prop: "revisions",
            rvprop: "content",
            rvslots: "main",
            titles: batch.join("|"),
        });
        for (const page of data.query.pages) {
            const content = page.revisions?.[0]?.slots?.main?.content;
            if (!content) {
                continue;
            }
            const template = pageTemplate[page.title];
            const infobox = parseInfobox(content, template);
            const image = plain(infobox.image).replace(/^(File|Image):/i, "") || `${page.title}.png`;
            items[page.title] = {
                name: page.title,
                category: plain(infobox.category) || INFOBOXES[template] || "",
                group: plain(infobox.group ?? infobox.type),
                subcategories: [],
                description: plain(infobox.desc ?? infobox.description),
                imageFile: image.split(/[|,]/)[0].trim(),
                image: "",
            };
        }
        process.stdout.write(".");
        await sleep(250);
    }
    console.log();

    // Sub-categories from the wiki category tree.
    const pageCategories = {};
    for (const batch of chunks(Object.keys(items), 50)) {
        Object.assign(pageCategories, await queryPageCategories(batch));
        process.stdout.write(".");
        await sleep(250);
    }
    console.log();
    const pathsByCategory = new Map();
    for (const category of new Set(Object.values(items).map(i => i.category).filter(c => c))) {
        pathsByCategory.set(category, await categoryPaths(category));
        process.stdout.write(".");
    }
    console.log();
    let withSubcategory = 0;
    for (const item of Object.values(items)) {
        const paths = pathsByCategory.get(item.category);
        const itemExcluded = new Set(EXCLUDED_ITEM_SUBCATEGORIES[item.name] ?? []);
        const found = (pageCategories[item.name] ?? [])
            .filter(c => !itemExcluded.has(c))
            .map(c => paths?.get(c))
            .filter(p => p !== undefined);
        // Drop a path that is a prefix of a longer one, e.g. [Decor Set] when [Decor Set, X] is present.
        const keys = found.map(p => p.join(""));
        item.subcategories = found
            .filter((_p, i) => !keys.some((k, j) => j !== i && (k.startsWith(`${keys[i]}`) || (k === keys[i] && j < i))))
            .sort((a, b) => a.join("/").localeCompare(b.join("/")));
        if (item.subcategories.length > 0) {
            withSubcategory++;
        }
    }
    console.log(`Items with a sub-category: ${withSubcategory}`);

    // Resolve image files to thumbnail URLs.
    const files = [...new Set(Object.values(items).map(i => `File:${i.imageFile}`))];
    const fileUrl = {};
    for (const batch of chunks(files, 50)) {
        const data = await api({
            action: "query",
            prop: "imageinfo",
            iiprop: "url",
            iiurlwidth: "128",
            titles: batch.join("|"),
        });
        const normalized = Object.fromEntries((data.query.normalized ?? []).map(n => [n.to, n.from]));
        for (const page of data.query.pages) {
            const info = page.imageinfo?.[0];
            if (info) {
                fileUrl[page.title] = info.thumburl ?? info.url;
                if (normalized[page.title]) {
                    fileUrl[normalized[page.title]] = fileUrl[page.title];
                }
            }
        }
        process.stdout.write(".");
        await sleep(250);
    }
    console.log();

    const normalizeFile = f => `File:${f.replaceAll("_", " ")}`.replace(/^File:(.)/, (_m, c) => `File:${c.toUpperCase()}`);
    let withImage = 0;
    for (const item of Object.values(items)) {
        item.image = fileUrl[`File:${item.imageFile}`] ?? fileUrl[normalizeFile(item.imageFile)] ?? "";
        if (item.image) {
            withImage++;
        }
        delete item.imageFile;
    }

    const sorted = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b)));
    await mkdir(path.dirname(outFile), { recursive: true });
    await writeFile(outFile, `${JSON.stringify(sorted, null, 1)}\n`, "utf8");
    console.log(`Wrote ${Object.keys(sorted).length} items (${withImage} with an image) to ${outFile}`);
};

await main();
