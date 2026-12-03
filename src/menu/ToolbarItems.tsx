import type { IconProp } from "@fortawesome/fontawesome-svg-core";
import {
    faBars,
    faCoins,
    faDoorOpen,
    faFileExport,
    faGear,
    faInfo,
    faQuestion,
    faRotate,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import * as React from "react";
import type { LocalizeFunction } from "../localization/Localization";
import type { ToolBarItem, ToolBarSeparator } from "./AppToolbar";
import type { MenuKeys } from "./MenuItems";

export const appToolbarItems = (
    mobile: boolean,
    groupByPrice: boolean,
    localize?: LocalizeFunction
): (ToolBarItem<MenuKeys> | ToolBarSeparator)[] => {
    const result: (ToolBarItem<MenuKeys> | ToolBarSeparator)[] = [];

    // Only add menu button if on mobile
    if (mobile) {
        result.push({
            icon: <FontAwesomeIcon icon={faBars as IconProp} />,
            title: localize?.("menu") ?? "Menu",
            tooltipTitle: localize?.("menu") ?? "Menu",
            clickActionObject: "menuDrawer",
        });
    }

    result.push(
        {
            icon: <FontAwesomeIcon icon={faRotate as IconProp} />,
            title: localize?.("refreshMenu") ?? "Refresh storage (F5)",
            tooltipTitle: localize?.("refreshMenu") ?? "Refresh storage (F5)",
            clickActionObject: "refreshMenu",
        },
        {
            icon: <FontAwesomeIcon icon={faFileExport as IconProp} />,
            title: localize?.("exportMenu") ?? "Export to JSON...",
            tooltipTitle: localize?.("exportTooltip") ?? "Export the storage items to a JSON file",
            clickActionObject: "exportMenu",
        },
        "|",
        {
            icon: <FontAwesomeIcon icon={faCoins as IconProp} />,
            title: localize?.("groupByPrice") ?? "Group by price",
            tooltipTitle: localize?.("groupByPriceTooltip") ?? "Group by price",
            clickActionObject: "groupByPriceToggle",
            toggled: groupByPrice,
        },
        "|",
        {
            icon: <FontAwesomeIcon icon={faGear as IconProp} />,
            title: localize?.("preferences") ?? "Preferences",
            tooltipTitle: localize?.("preferences") ?? "Preferences",
            clickActionObject: "preferencesMenu",
        },
        {
            icon: <FontAwesomeIcon icon={faDoorOpen as IconProp} />,
            title: localize?.("exitMenu") ?? "Exit",
            tooltipTitle: localize?.("exitMenu") ?? "Exit",
            clickActionObject: "exitMenu",
        },
        "|",
        {
            icon: <FontAwesomeIcon icon={faQuestion as IconProp} />,
            title: localize?.("helpContentsMenu") ?? "Help (F1)",
            tooltipTitle: localize?.("helpContentsMenu") ?? "Help (F1)",
            clickActionObject: "helpContentsMenu",
        },
        {
            icon: <FontAwesomeIcon icon={faInfo as IconProp} />,
            title: localize?.("aboutMenu") ?? "About",
            tooltipTitle: localize?.("aboutMenu") ?? "About",
            clickActionObject: "aboutMenu",
        }
    );

    return result;
};
