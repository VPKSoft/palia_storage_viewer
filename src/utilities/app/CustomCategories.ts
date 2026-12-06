import type { CustomCategory } from "./Settings";

/** Why a custom category name is not valid. */
export type CategoryNameError = "empty" | "duplicate";

/**
 * Checks a custom category name.
 * @param name The name to check.
 * @param categories The existing custom categories.
 * @param exceptId The category being renamed; its own name is not a duplicate.
 * @returns The error or `null` if the name is valid.
 */
export const validateCategoryName = (
    name: string,
    categories: CustomCategory[],
    exceptId?: string
): CategoryNameError | null => {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
        return "empty";
    }
    const lower = trimmed.toLocaleLowerCase();
    return categories.some(c => c.id !== exceptId && c.name.toLocaleLowerCase() === lower) ? "duplicate" : null;
};

/**
 * Creates a custom category.
 * @param name The category name.
 * @param items The asset names of the items in the category.
 * @returns The new category.
 */
export const createCustomCategory = (name: string, items: Iterable<string>): CustomCategory => ({
    id: crypto.randomUUID(),
    name: name.trim(),
    items: [...new Set(items)],
});

/**
 * Adds items to a custom category.
 * @param categories The custom categories.
 * @param id The category to add the items to.
 * @param items The asset names of the items.
 * @returns The updated categories.
 */
export const addToCustomCategory = (categories: CustomCategory[], id: string, items: Iterable<string>) =>
    categories.map(c => (c.id === id ? { ...c, items: [...new Set([...c.items, ...items])] } : c));

/**
 * Removes items from a custom category.
 * @param categories The custom categories.
 * @param id The category to remove the items from.
 * @param items The asset names of the items.
 * @returns The updated categories.
 */
export const removeFromCustomCategory = (categories: CustomCategory[], id: string, items: Iterable<string>) => {
    const remove = new Set(items);
    return categories.map(c => (c.id === id ? { ...c, items: c.items.filter(i => !remove.has(i)) } : c));
};

/**
 * Renames a custom category.
 * @param categories The custom categories.
 * @param id The category to rename.
 * @param name The new name.
 * @returns The updated categories.
 */
export const renameCustomCategory = (categories: CustomCategory[], id: string, name: string) =>
    categories.map(c => (c.id === id ? { ...c, name: name.trim() } : c));

/**
 * Deletes a custom category. The items themselves are not affected.
 * @param categories The custom categories.
 * @param id The category to delete.
 * @returns The remaining categories.
 */
export const deleteCustomCategory = (categories: CustomCategory[], id: string) => categories.filter(c => c.id !== id);

/**
 * Sorts custom categories by name.
 * @param categories The custom categories.
 * @returns A sorted copy.
 */
export const sortCustomCategories = (categories: CustomCategory[]) =>
    [...categories].sort((a, b) => a.name.localeCompare(b.name));
