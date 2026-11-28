/**
 * Generates src/data/wikiItems.json from https://palia.wiki.gg.
 *
 * Every wiki item page uses the `ItemInfobox` template (that template is also what puts a page into
 * the sub-categories of Category:Items), so the pages embedding the template are the item list.
 * For each item the infobox `category`, `desc` and `image` fields are read and the image file is
 * resolved to a 128px thumbnail URL.
 *
 * Usage: node scripts/fetch-wiki-items.mjs
 */
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://palia.wiki.gg/api.php";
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
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const api = async params => {
    const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
    for (let attempt = 1; ; attempt++) {
        const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
        if (response.ok) {
            return response.json();
        }
        if (attempt >= 5) {
            throw new Error(`${response.status} ${response.statusText} for ${url}`);
        }
        await sleep(1000 * attempt);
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
                description: plain(infobox.desc ?? infobox.description),
                imageFile: image.split(/[|,]/)[0].trim(),
                image: "",
            };
        }
        process.stdout.write(".");
        await sleep(250);
    }
    console.log();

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
