import type { IconProp } from "@fortawesome/fontawesome-svg-core";
import { faBoxOpen, faRotate, faStar } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { open } from "@tauri-apps/plugin-shell";
import { Alert, Button, Empty, Input, Segmented, Select, Spin, Tag, Tooltip } from "antd";
import classNames from "classnames";
import Fuse from "fuse.js";
import * as React from "react";
import { styled } from "styled-components";
import { useAntdToken } from "../../context/AntdThemeContext";
import type { LocalizeFunction } from "../../localization/Localization";
import type { StorageSnapshot, ViewItem } from "../../utilities/app/PaliaStorage";
import type { CommonProps } from "../Types";

type PoolFilter = "all" | "Primary" | "Lockbox";
type QualityFilter = "all" | "starred" | "normal";
type SortMode = "relevance" | "amount" | "name" | "category";

/**
 * The props for the {@link StorageView} component.
 */
type StorageViewProps = {
    /** The latest storage snapshot or `null` if the storage has not been read yet. */
    snapshot: StorageSnapshot | null;
    /** The items of the snapshot combined with the wiki data. */
    items: ViewItem[];
    /** A value indicating whether a refresh is in progress. */
    loading: boolean;
    /** Reads the storage again. */
    onRefresh: () => void;
    translate: LocalizeFunction;
} & CommonProps;

const numberFormat = new Intl.NumberFormat();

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
    items,
    loading,
    onRefresh,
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

    const categoryOptions = React.useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of items) {
            counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
        }
        return [...counts.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([category, count]) => ({ value: category, label: `${category} (${count})` }));
    }, [items]);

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
            const selected = new Set(categories);
            result = result.filter(i => selected.has(i.category));
        }
        switch (sortMode === "relevance" && query.length === 0 ? "amount" : sortMode) {
            case "amount": {
                result.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
                break;
            }
            case "name": {
                result.sort((a, b) => a.name.localeCompare(b.name) || b.qualityStars - a.qualityStars);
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
                <Select
                    className="StorageView-categories"
                    mode="multiple"
                    allowClear
                    maxTagCount="responsive"
                    placeholder={translate("categoryPlaceholder")}
                    options={categoryOptions}
                    value={categories}
                    onChange={setCategories}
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

            {snapshot !== null && snapshot.error.length > 0 && (
                <Alert
                    className="StorageView-alert"
                    type={snapshot.processFound ? "error" : "info"}
                    showIcon
                    title={snapshot.processFound ? snapshot.error : translate("processNotRunning")}
                />
            )}
            {inconsistent && (
                <Alert className="StorageView-alert" type="warning" showIcon title={translate("storageInconsistent")} />
            )}

            {snapshot !== null && snapshot.error.length === 0 && (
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
                ) : (
                    <div className="StorageView-grid">
                        {visibleItems.map(item => (
                            <div
                                key={item.key}
                                className={classNames("StorageView-card", item.wikiUrl && "StorageView-card-link")}
                                style={{
                                    background: token.colorBgContainer,
                                    borderColor: token.colorBorderSecondary,
                                }}
                                title={item.wikiUrl ? translate("openWiki") : undefined}
                                onClick={() => openWiki(item)}
                            >
                                <div className="StorageView-card-top">
                                    {item.image ? (
                                        <img className="StorageView-image" src={item.image} alt="" loading="lazy" />
                                    ) : (
                                        <div
                                            className="StorageView-image StorageView-noimage"
                                            style={{ background: token.colorFillSecondary }}
                                        >
                                            <FontAwesomeIcon icon={faBoxOpen as IconProp} />
                                        </div>
                                    )}
                                    <div className="StorageView-card-head">
                                        <div className="StorageView-name">
                                            {item.qualityStars > 0 && (
                                                <Tooltip title={translate("qualityStarred")}>
                                                    <FontAwesomeIcon
                                                        icon={faStar as IconProp}
                                                        className="StorageView-star"
                                                    />{" "}
                                                </Tooltip>
                                            )}
                                            {item.name}
                                        </div>
                                        <div className="StorageView-tags">
                                            <Tag color="blue">{item.category}</Tag>
                                            {pool === "all" && item.pool !== "Primary" && (
                                                <Tag color="gold">{translate("poolLockbox")}</Tag>
                                            )}
                                        </div>
                                    </div>
                                    <div className="StorageView-amount" style={{ color: token.colorPrimary }}>
                                        {numberFormat.format(item.amount)}
                                        {item.stacks > 1 && (
                                            <div className="StorageView-muted StorageView-stacks">
                                                {translate("stacks", undefined, { count: item.stacks })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                {item.description && (
                                    <div className="StorageView-description StorageView-muted" title={item.description}>
                                        {item.description}
                                    </div>
                                )}
                            </div>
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
    .StorageView-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
        border: 1px solid;
        border-radius: 8px;
        padding: 8px;
        min-width: 0;
    }
    .StorageView-card-link {
        cursor: pointer;
    }
    .StorageView-card-link:hover {
        filter: brightness(1.08);
    }
    .StorageView-card-top {
        display: flex;
        gap: 8px;
        align-items: flex-start;
    }
    .StorageView-image {
        width: 56px;
        height: 56px;
        object-fit: contain;
        flex: none;
        border-radius: 6px;
    }
    .StorageView-noimage {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;
        opacity: 0.6;
    }
    .StorageView-card-head {
        flex: 1;
        min-width: 0;
    }
    .StorageView-star {
        color: #f5b301;
    }
    .StorageView-name {
        font-weight: 600;
        line-height: 20px;
        overflow-wrap: anywhere;
    }
    .StorageView-tags {
        margin-top: 4px;
    }
    .StorageView-amount {
        font-size: 20px;
        font-weight: 700;
        text-align: right;
        white-space: nowrap;
    }
    .StorageView-stacks {
        font-size: 11px;
        font-weight: 400;
        line-height: 14px;
    }
    .StorageView-description {
        font-size: 12px;
        line-height: 16px;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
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
