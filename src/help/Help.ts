import type { Locales } from "../localization/Localization";
import helpEnglish from "./en/help.md?raw";
import helpFinnish from "./fi/help.md?raw";

/** The help Markdown per locale. A locale without its own help falls back to English. */
const helpDocuments: Partial<Record<Locales, string>> = {
    en: helpEnglish,
    fi: helpFinnish,
};

/**
 * The bundled screenshots by file name. Vite copies the images to the build output and returns their URLs.
 * A locale-specific image in `img/<locale>/` takes precedence over the shared one in `img/`.
 */
const imageModules = import.meta.glob<string>("./img/**/*.{png,jpg,jpeg,webp,gif,svg}", {
    eager: true,
    query: "?url",
    import: "default",
});

/** A heading of the help document listed in the table of contents. */
export type HelpHeading = {
    /** The element id of the heading. */
    id: string;
    /** The heading text. */
    title: string;
};

/**
 * Gets the help Markdown for a locale.
 * @param locale The locale code, e.g. `en` or `fi`.
 * @returns The Markdown text.
 */
export const getHelpDocument = (locale: string): string => helpDocuments[locale as Locales] ?? helpEnglish;

/**
 * Gets the URL of a bundled help image.
 * @param fileName The image file name used in the Markdown, e.g. `main-view.png`.
 * @param locale The locale code.
 * @returns The URL or `undefined` if the image is not bundled.
 */
export const getHelpImageUrl = (fileName: string, locale: string): string | undefined =>
    imageModules[`./img/${locale}/${fileName}`] ?? imageModules[`./img/${fileName}`];

/**
 * Creates an element id from a heading text.
 * @param text The heading text.
 * @returns The id, e.g. `help-reading-the-storage`.
 */
export const headingId = (text: string): string =>
    `help-${text
        .toLowerCase()
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}`;

/**
 * Lists the second-level headings (`## `) of a Markdown document for the table of contents.
 * @param markdown The Markdown text.
 * @returns The headings in document order.
 */
export const getHelpHeadings = (markdown: string): HelpHeading[] =>
    markdown
        .split("\n")
        .filter(line => line.startsWith("## "))
        .map(line => {
            const title = line.slice(3).trim();
            return { id: headingId(title), title };
        });
