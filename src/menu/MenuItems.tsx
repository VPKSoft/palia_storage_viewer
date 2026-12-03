import type { IconProp } from "@fortawesome/fontawesome-svg-core";
import {
    faCircleQuestion,
    faDoorOpen,
    faFile,
    faFileExport,
    faGear,
    faInfo,
    faQuestion,
    faRotate,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import * as React from "react";
import type { LocalizeFunction } from "../localization/Localization";
import type { MenuItems } from "./AppMenu";

export const appMenuItems = (localize?: LocalizeFunction): MenuItems => [
    {
        key: "fileMenu",
        label: localize?.("fileMenu") ?? "File",
        icon: <FontAwesomeIcon icon={faFile as IconProp} />,
        children: [
            {
                key: "refreshMenu",
                label: localize?.("refreshMenu") ?? "Refresh storage (F5)",
                icon: <FontAwesomeIcon icon={faRotate as IconProp} />,
            },
            {
                key: "exportMenu",
                label: localize?.("exportMenu") ?? "Export to JSON...",
                icon: <FontAwesomeIcon icon={faFileExport as IconProp} />,
            },
            {
                type: "divider",
            },
            {
                key: "preferencesMenu",
                label: localize?.("preferences") ?? "Preferences",
                icon: <FontAwesomeIcon icon={faGear as IconProp} />,
            },
            {
                type: "divider",
            },
            {
                key: "exitMenu",
                label: localize?.("exitMenu") ?? "Exit",
                icon: <FontAwesomeIcon icon={faDoorOpen as IconProp} />,
            },
        ],
    },
    {
        key: "helpMenu",
        label: localize?.("helpMenu") ?? "Help",
        icon: <FontAwesomeIcon icon={faCircleQuestion as IconProp} />,
        children: [
            {
                key: "helpContentsMenu",
                label: localize?.("helpContentsMenu") ?? "Help (F1)",
                icon: <FontAwesomeIcon icon={faQuestion as IconProp} />,
            },
            {
                type: "divider",
            },
            {
                key: "aboutMenu",
                label: localize?.("aboutMenu") ?? "About",
                icon: <FontAwesomeIcon icon={faInfo as IconProp} />,
            },
        ],
    },
];

export type MenuKeys =
    | "fileMenu"
    | "helpMenu"
    | "aboutMenu"
    | "helpContentsMenu"
    | "exitMenu"
    | "preferencesMenu"
    | "menuDrawer"
    | "refreshMenu"
    | "exportMenu"
    | "groupByPriceToggle";
