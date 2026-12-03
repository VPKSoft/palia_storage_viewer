import type { IconProp } from "@fortawesome/fontawesome-svg-core";
import { faBoxOpen, faGrip, faRotate, faStar, faTableCellsLarge } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { open } from "@tauri-apps/plugin-shell";
import { Alert, Button, Empty, Input, Popover, Segmented, Select, Spin, Tooltip, TreeSelect } from "antd";
import classNames from "classnames";
import Fuse from "fuse.js";
import * as React from "react";
import { styled } from "styled-components";
import { useAntdToken } from "../../context/AntdThemeContext";
import type { LocalizeFunction } from "../../localization/Localization";
import type { StorageSnapshot, ViewItem } from "../../utilities/app/PaliaStorage";
import type { ViewMode } from "../../utilities/app/Settings";
import type { CommonProps } from "../Types";
import { ItemCard } from "./ItemCard";

type PoolFilter = "all" | "Primary" | "Lockbox";

const STAR_COLOR = "#f5b301";
type QualityFilter = "all" | "starred" | "normal";
type SortMode = "relevance" | "amount" | "name" | "category";

/** Separates the levels of a category tree key, e.g. `Decor␟Decor Set␟Aristocrat's Decor`. */
const CATEGORY_SEPARATOR = "";

/** A node of the category filter tree. */
type CategoryNode = {
    value: string;
    title: string;
    /** The node name without the item count, used by the dropdown search. */
    name: string;
    children?: CategoryNode[];
};

/**
 * Gets the category tree keys of an item: the category itself and every prefix of its sub-category paths.
 * @param item The item.
 * @returns The keys, e.g. `["Decor", "Decor␟Decor Set", "Decor␟Decor Set␟Aristocrat's Decor"]`.
 */
const categoryKeys = (item: ViewItem) => {
    const keys = new Set<string>([item.category]);
    for (const path of item.subcategories) {
        let key = item.category;
        for (const part of path) {
            key = `${key}${CATEGORY_SEPARATOR}${part}`;
            keys.add(key);
        }
    }
    return keys;
};

/**
 * Builds the category filter tree from the items, with the item count of each node.
 * @param items The items.
 * @returns The root nodes sorted by name.
 */
const buildCategoryTree = (items: ViewItem[]): CategoryNode[] => {
    const counts = new Map<string, number>();
    for (const item of items) {
        for (const key of categoryKeys(item)) {
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
    }
    const roots: CategoryNode[] = [];
    const nodes = new Map<string, CategoryNode>();
    // Fewer levels first, so every parent exists before its children.
    const keys = [...counts.keys()].sort(
        (a, b) => a.split(CATEGORY_SEPARATOR).length - b.split(CATEGORY_SEPARATOR).length
    );
    for (const key of keys) {
        const separator = key.lastIndexOf(CATEGORY_SEPARATOR);
        const name = key.slice(separator + 1);
        const node: CategoryNode = { value: key, name, title: `${name} (${counts.get(key)})` };
        nodes.set(key, node);
        const parent = separator < 0 ? undefined : nodes.get(key.slice(0, separator));
        if (parent === undefined) {
            roots.push(node);
        } else {
            parent.children ??= [];
            parent.children.push(node);
        }
    }
    const sortNodes = (list: CategoryNode[]) => {
        list.sort((a, b) => a.name.localeCompare(b.name));
        for (const node of list) {
            if (node.children) {
                sortNodes(node.children);
            }
        }
    };
    sortNodes(roots);
    return roots;
};

/**
 * The props for the {@link StorageView} component.
 */
type StorageViewProps = {
    /** The latest successfully read (or saved) storage snapshot or `null` if there is none. */
    snapshot: StorageSnapshot | null;
    /** The latest read if it failed, otherwise `null`. */
    readError: StorageSnapshot | null;
    /** The items of the snapshot combined with the wiki data. */
    items: ViewItem[];
    /** A value indicating whether a refresh is in progress. */
    loading: boolean;
    /** Reads the storage again. */
    onRefresh: () => void;
    /** The current view mode, stored in the settings file. */
    viewMode: ViewMode;
    /** Called when the user changes the view mode. */
    onViewModeChange: (value: ViewMode) => void;
    translate: LocalizeFunction;
} & CommonProps;

const numberFormat = new Intl.NumberFormat();
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const compactNumberFormat = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

const fuseOptions = {
    keys: [
        { name: "name", weight: 0.6 },
        { name: "category", weight: 0.25 },
        { name: "description", weight: 0.15 },
    ],
    // Strict enough that a word inside a long description must match closely, but still
    // tolerant of a typo or two in item names.
    threshold: 0.2,
    ignoreLocation: true,
    minMatchCharLength: 2,
};

/**
 * A card view of the Palia storage with a fuzzy search over the item name, category and description.
 * @param param0 The component props: {@link StorageViewProps}.
 * @returns A component.
 */
const StorageViewComponent = ({
    className, //
    snapshot,
    readError,
    items,
    loading,
    onRefresh,
    viewMode,
    onViewModeChange,
    translate,
}: StorageViewProps) => {
    const [search, setSearch] = React.useState("");
    const [categories, setCategories] = React.useState<string[]>([]);
    const [pool, setPool] = React.useState<PoolFilter>("all");
    const [quality, setQuality] = React.useState<QualityFilter>("all");
    // "Relevance" keeps the search result order while searching and sorts by amount otherwise.
    const [sortMode, setSortMode] = React.useState<SortMode>("relevance");
    const { token } = useAntdToken();

    const fuse = React.useMemo(() => new Fuse(items, fuseOptions), [items]);

    const categoryTree = React.useMemo(() => buildCategoryTree(items), [items]);

    const visibleItems = React.useMemo(() => {
        const query = search.trim();
        let result = query.length > 0 ? fuse.search(query).map(r => r.item) : [...items];
        if (pool !== "all") {
            result = result.filter(i => i.pool === pool);
        }
        if (quality !== "all") {
            result = result.filter(i => i.qualityStars > 0 === (quality === "starred"));
        }
        if (categories.length > 0) {
            result = result.filter(i => {
                const keys = categoryKeys(i);
                return categories.some(c => keys.has(c));
            });
        }
        switch (sortMode === "relevance" && query.length === 0 ? "amount" : sortMode) {
            case "amount": {
                result.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
                break;
            }
            case "name": {
                result.sort(
                    (a, b) =>
                        a.name.localeCompare(b.name) ||
                        b.qualityStars - a.qualityStars ||
                        (b.ingredientValue ?? 0) - (a.ingredientValue ?? 0)
                );
                break;
            }
            case "category": {
                result.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
                break;
            }
            default: {
                // Relevance: keep the Fuse.js result order.
                break;
            }
        }
        return result;
    }, [categories, fuse, items, pool, quality, search, sortMode]);

    const visibleAmount = React.useMemo(() => visibleItems.reduce((sum, i) => sum + i.amount, 0), [visibleItems]);

    const onSearchChange = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setSearch(e.target.value);
    }, []);

    const openWiki = React.useCallback((item: ViewItem) => {
        if (item.wikiUrl.length > 0) {
            void open(item.wikiUrl);
        }
    }, []);

    const inconsistent = snapshot?.pools.some(p => !p.consistent || !p.fullyLoaded) ?? false;
    // The items are not live when they were loaded from the saved copy or the latest read failed.
    const showingSaved = snapshot !== null && (snapshot.cached || readError !== null);
    const readAt = snapshot !== null && snapshot.readAt > 0 ? dateTimeFormat.format(new Date(snapshot.readAt)) : "";

    return (
        <div className={classNames(StorageView.name, className)}>
            <div className="StorageView-filters">
                <Input.Search
                    className="StorageView-search"
                    placeholder={translate("searchPlaceholder")}
                    allowClear
                    value={search}
                    onChange={onSearchChange}
                />
                <TreeSelect<string[]>
                    className="StorageView-categories"
                    multiple
                    allowClear
                    showSearch={{ treeNodeFilterProp: "name" }}
                    maxTagCount="responsive"
                    placeholder={translate("categoryPlaceholder")}
                    treeData={categoryTree}
                    value={categories}
                    onChange={setCategories}
                    listHeight={400}
                    popupMatchSelectWidth={320}
                />
                <Segmented<PoolFilter>
                    value={pool}
                    onChange={setPool}
                    options={[
                        { value: "all", label: translate("allPools") },
                        { value: "Primary", label: translate("poolPrimary") },
                        { value: "Lockbox", label: translate("poolLockbox") },
                    ]}
                />
                <Segmented<QualityFilter>
                    value={quality}
                    onChange={setQuality}
                    options={[
                        { value: "all", label: translate("allQualities") },
                        {
                            value: "starred",
                            label: (
                                <span className="StorageView-star-label">
                                    <FontAwesomeIcon icon={faStar as IconProp} className="StorageView-star" />{" "}
                                    {translate("qualityStarred")}
                                </span>
                            ),
                        },
                        { value: "normal", label: translate("qualityNormal") },
                    ]}
                />
                <Select<SortMode>
                    className="StorageView-sort"
                    value={sortMode}
                    onChange={setSortMode}
                    options={[
                        { value: "relevance", label: translate("sortRelevance") },
                        { value: "amount", label: translate("sortAmount") },
                        { value: "name", label: translate("sortName") },
                        { value: "category", label: translate("sortCategory") },
                    ]}
                />
                <Segmented<ViewMode>
                    value={viewMode}
                    onChange={onViewModeChange}
                    options={[
                        {
                            value: "cards",
                            icon: <FontAwesomeIcon icon={faTableCellsLarge as IconProp} />,
                            title: translate("viewCards"),
                        },
                        {
                            value: "icons",
                            icon: <FontAwesomeIcon icon={faGrip as IconProp} />,
                            title: translate("viewIcons"),
                        },
                    ]}
                />
                <Tooltip title={translate("refreshTooltip")}>
                    <Button
                        type="primary"
                        icon={<FontAwesomeIcon icon={faRotate as IconProp} spin={loading} />}
                        onClick={onRefresh}
                        disabled={loading}
                    >
                        {translate("buttonRefresh")}
                    </Button>
                </Tooltip>
            </div>

            {readError !== null && (readError.processFound || snapshot === null) && (
                <Alert
                    className="StorageView-alert"
                    type={readError.processFound ? "error" : "info"}
                    showIcon
                    title={readError.processFound ? readError.error : translate("processNotRunning")}
                />
            )}
            {showingSaved && (
                <Alert
                    className="StorageView-alert"
                    type="info"
                    showIcon
                    title={
                        readAt.length > 0
                            ? translate("savedStorageShown", undefined, { time: readAt })
                            : translate("savedStorageShownNoTime")
                    }
                />
            )}
            {inconsistent && (
                <Alert className="StorageView-alert" type="warning" showIcon title={translate("storageInconsistent")} />
            )}

            {snapshot !== null && (
                <div className="StorageView-status">
                    {snapshot.pools.map(p => (
                        <span key={p.name}>
                            {translate(p.name === "Primary" ? "poolPrimary" : "poolLockbox")}:{" "}
                            {numberFormat.format(p.itemCount)} / {numberFormat.format(p.itemCapacity)}
                        </span>
                    ))}
                    <span>
                        {translate("itemsShown", undefined, {
                            shown: numberFormat.format(visibleItems.length),
                            total: numberFormat.format(items.length),
                            amount: numberFormat.format(visibleAmount),
                        })}
                    </span>
                    <span className="StorageView-muted">
                        {readAt.length > 0 && `${translate("readAt", undefined, { time: readAt })}, `}
                        {translate("readInfo", undefined, { pid: snapshot.pid, ms: snapshot.elapsedMs })}
                    </span>
                </div>
            )}

            <Spin spinning={loading} wrapperClassName="StorageView-spin">
                {items.length === 0 ? (
                    <Empty
                        className="StorageView-empty"
                        image={<FontAwesomeIcon icon={faBoxOpen as IconProp} size="4x" />}
                        description={snapshot === null ? translate("pressRefresh") : translate("noItems")}
                    />
                ) : viewMode === "icons" ? (
                    <div className="StorageView-icon-grid">
                        {visibleItems.map(item => (
                            <Popover
                                key={item.key}
                                arrow={false}
                                mouseEnterDelay={0.25}
                                mouseLeaveDelay={0}
                                destroyOnHidden
                                content={<ItemCard item={item} showPool={pool === "all"} popup translate={translate} />}
                            >
                                <div
                                    className={classNames(
                                        "StorageView-icon",
                                        item.wikiUrl && "StorageView-icon-link",
                                        item.qualityStars > 0 && "StorageView-icon-starred"
                                    )}
                                    style={{
                                        background: token.colorBgContainer,
                                        borderColor: item.qualityStars > 0 ? STAR_COLOR : token.colorBorderSecondary,
                                    }}
                                    onClick={() => openWiki(item)}
                                >
                                    {item.image ? (
                                        <img
                                            className="StorageView-icon-image"
                                            src={item.image}
                                            alt=""
                                            loading="lazy"
                                        />
                                    ) : (
                                        <FontAwesomeIcon
                                            icon={faBoxOpen as IconProp}
                                            className="StorageView-icon-noimage"
                                        />
                                    )}
                                    {item.qualityStars > 0 && (
                                        <FontAwesomeIcon icon={faStar as IconProp} className="StorageView-icon-star" />
                                    )}
                                    <span
                                        className="StorageView-icon-amount"
                                        style={{ background: token.colorBgElevated, color: token.colorText }}
                                    >
                                        {compactNumberFormat.format(item.amount)}
                                    </span>
                                </div>
                            </Popover>
                        ))}
                    </div>
                ) : (
                    <div className="StorageView-grid">
                        {visibleItems.map(item => (
                            <ItemCard
                                key={item.key}
                                item={item}
                                showPool={pool === "all"}
                                onClick={item.wikiUrl ? () => openWiki(item) : undefined}
                                translate={translate}
                            />
                        ))}
                    </div>
                )}
            </Spin>

            <div className="StorageView-footer StorageView-muted">
                <span>{translate("disclaimer")}</span>
                <span>{translate("wikiAttribution")}</span>
            </div>
        </div>
    );
};

const StorageView = styled(StorageViewComponent)`
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    flex: 1;
    padding: 0 10px 6px 10px;
    .StorageView-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
    }
    .StorageView-search {
        flex: 2 1 260px;
    }
    .StorageView-categories {
        flex: 1 1 220px;
        min-width: 180px;
    }
    .StorageView-sort {
        width: 140px;
    }
    .StorageView-status {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
        font-size: 13px;
    }
    .StorageView-muted {
        opacity: 0.65;
    }
    .StorageView-spin {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
    }
    .StorageView-empty {
        margin-top: 10vh;
    }
    .StorageView-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
        gap: 8px;
        padding-right: 4px;
    }
    .StorageView-icon-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, 76px);
        gap: 6px;
        padding-right: 4px;
    }
    .StorageView-icon {
        position: relative;
        width: 76px;
        height: 76px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid;
        border-radius: 8px;
    }
    .StorageView-icon-starred {
        border-width: 2px;
    }
    .StorageView-icon-link {
        cursor: pointer;
    }
    .StorageView-icon:hover {
        filter: brightness(1.08);
    }
    .StorageView-icon-image {
        width: 56px;
        height: 56px;
        object-fit: contain;
    }
    .StorageView-icon-noimage {
        font-size: 28px;
        opacity: 0.6;
    }
    .StorageView-icon-star {
        position: absolute;
        top: 3px;
        left: 4px;
        font-size: 14px;
        color: ${STAR_COLOR};
        filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.8));
    }
    .StorageView-icon-amount {
        position: absolute;
        right: 3px;
        bottom: 3px;
        padding: 0 4px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 700;
        line-height: 16px;
        opacity: 0.9;
    }
    .StorageView-star {
        color: ${STAR_COLOR};
    }
    .StorageView-footer {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 4px 16px;
        font-size: 11px;
    }
`;

export { StorageView };
