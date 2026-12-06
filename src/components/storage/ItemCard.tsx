import type { IconProp } from "@fortawesome/fontawesome-svg-core";
import { faBoxOpen, faCircleCheck, faStar, faUserTag } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Tag, Tooltip } from "antd";
import classNames from "classnames";
import * as React from "react";
import { styled } from "styled-components";
import { useAntdToken } from "../../context/AntdThemeContext";
import type { LocalizeFunction } from "../../localization/Localization";
import type { ViewItem } from "../../utilities/app/PaliaStorage";
import type { CommonProps } from "../Types";

const numberFormat = new Intl.NumberFormat();

/**
 * The props for the {@link ItemCard} component.
 */
type ItemCardProps = {
    /** The item to show. */
    item: ViewItem;
    /** A value indicating whether the lockbox tag is shown for lockbox items. */
    showPool: boolean;
    /**
     * A value indicating whether the card is shown inside a popup (the icon view hover card).
     * A popup card has no border or background of its own and shows the full description.
     */
    popup?: boolean;
    /** The names of the custom categories the item belongs to. */
    customCategories?: string[];
    /** `true` or `false` when items are being selected (the card shows whether it is selected), otherwise `undefined`. */
    selected?: boolean;
    /** Called when the card is clicked. */
    onClick?: () => void;
    translate: LocalizeFunction;
} & CommonProps;

/**
 * A card showing the full data of a single storage item.
 * @param param0 The component props: {@link ItemCardProps}.
 * @returns A component.
 */
const ItemCardComponent = ({
    className, //
    item,
    showPool,
    popup = false,
    customCategories,
    selected,
    onClick,
    translate,
}: ItemCardProps) => {
    const { token } = useAntdToken();

    return (
        <div
            className={classNames(
                ItemCard.name,
                className,
                popup && "ItemCard-popup",
                onClick && "ItemCard-link",
                selected && "ItemCard-selected"
            )}
            style={
                popup
                    ? undefined
                    : {
                          background: selected ? token.colorPrimaryBg : token.colorBgContainer,
                          borderColor: selected ? token.colorPrimary : token.colorBorderSecondary,
                          boxShadow: selected ? `0 0 0 1px ${token.colorPrimary}` : undefined,
                      }
            }
            title={!popup && selected === undefined && item.wikiUrl ? translate("openWiki") : undefined}
            onClick={onClick}
        >
            <div className="ItemCard-top">
                <div className="ItemCard-image-wrap">
                    {item.image ? (
                        <img className="ItemCard-image" src={item.image} alt="" loading="lazy" />
                    ) : (
                        <div
                            className="ItemCard-image ItemCard-noimage"
                            style={{ background: token.colorFillSecondary }}
                        >
                            <FontAwesomeIcon icon={faBoxOpen as IconProp} />
                        </div>
                    )}
                    {selected && (
                        <FontAwesomeIcon
                            icon={faCircleCheck as IconProp}
                            className="ItemCard-check"
                            style={{ color: token.colorPrimary, background: token.colorBgContainer }}
                        />
                    )}
                </div>
                <div className="ItemCard-head">
                    <div className="ItemCard-name">
                        {item.qualityStars > 0 &&
                            (popup ? (
                                <>
                                    <FontAwesomeIcon icon={faStar as IconProp} className="ItemCard-star" />{" "}
                                </>
                            ) : (
                                <Tooltip title={translate("qualityStarred")}>
                                    <FontAwesomeIcon icon={faStar as IconProp} className="ItemCard-star" />{" "}
                                </Tooltip>
                            ))}
                        {item.name}
                    </div>
                    <div className="ItemCard-tags">
                        <Tag color="blue">{item.category}</Tag>
                        {customCategories?.map(name => (
                            <Tag
                                key={name}
                                color="purple"
                                icon={<FontAwesomeIcon icon={faUserTag as IconProp} className="ItemCard-tag-icon" />}
                                title={translate("customCategory")}
                            >
                                {name}
                            </Tag>
                        ))}
                        {showPool && item.pool !== "Primary" && <Tag color="gold">{translate("poolLockbox")}</Tag>}
                        {item.ingredientValue !== null && item.ingredientValue > 0 && (
                            <Tag color="green" title={translate("ingredientValueTooltip")}>
                                {translate("ingredientValue", undefined, {
                                    value: numberFormat.format(item.ingredientValue),
                                })}
                            </Tag>
                        )}
                    </div>
                </div>
                <div className="ItemCard-amount" style={{ color: token.colorPrimary }}>
                    {numberFormat.format(item.amount)}
                    {item.stacks > 1 && (
                        <div className="ItemCard-muted ItemCard-stacks">
                            {translate("stacks", undefined, { count: item.stacks })}
                        </div>
                    )}
                </div>
            </div>
            {item.description && (
                <div className="ItemCard-description ItemCard-muted" title={popup ? undefined : item.description}>
                    {item.description}
                </div>
            )}
            {popup && selected === undefined && item.wikiUrl && (
                <div className="ItemCard-hint ItemCard-muted">{translate("openWikiClick")}</div>
            )}
        </div>
    );
};

const ItemCard = styled(ItemCardComponent)`
    display: flex;
    flex-direction: column;
    gap: 6px;
    border: 1px solid;
    border-radius: 8px;
    padding: 8px;
    min-width: 0;
    &.ItemCard-popup {
        border: none;
        padding: 0;
        width: 280px;
    }
    &.ItemCard-link:not(.ItemCard-popup) {
        cursor: pointer;
    }
    &.ItemCard-link:not(.ItemCard-popup):hover {
        filter: brightness(1.08);
    }
    .ItemCard-muted {
        opacity: 0.65;
    }
    .ItemCard-top {
        display: flex;
        gap: 8px;
        align-items: flex-start;
    }
    .ItemCard-image-wrap {
        position: relative;
        flex: none;
    }
    .ItemCard-check {
        position: absolute;
        top: -4px;
        left: -4px;
        font-size: 18px;
        border-radius: 50%;
    }
    .ItemCard-tag-icon {
        margin-inline-end: 4px;
    }
    .ItemCard-image {
        width: 56px;
        height: 56px;
        object-fit: contain;
        flex: none;
        border-radius: 6px;
    }
    .ItemCard-noimage {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;
        opacity: 0.6;
    }
    .ItemCard-head {
        flex: 1;
        min-width: 0;
    }
    .ItemCard-star {
        color: #f5b301;
    }
    .ItemCard-name {
        font-weight: 600;
        line-height: 20px;
        overflow-wrap: anywhere;
    }
    .ItemCard-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 0;
        margin-top: 4px;
    }
    .ItemCard-amount {
        font-size: 20px;
        font-weight: 700;
        text-align: right;
        white-space: nowrap;
    }
    .ItemCard-stacks {
        font-size: 11px;
        font-weight: 400;
        line-height: 14px;
    }
    .ItemCard-description {
        font-size: 12px;
        line-height: 16px;
    }
    &:not(.ItemCard-popup) .ItemCard-description {
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
    }
    .ItemCard-hint {
        font-size: 11px;
    }
`;

export { ItemCard };
