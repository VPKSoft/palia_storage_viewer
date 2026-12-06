import { save } from "@tauri-apps/plugin-dialog";
import { type } from "@tauri-apps/plugin-os";
import { exit } from "@tauri-apps/plugin-process";
import { Drawer } from "antd";
import classNames from "classnames";
import * as React from "react";
import { styled } from "styled-components";
import "./App.css";
import { StyledTitle } from "./components/app/WindowTitle";
import { AboutPopup } from "./components/popups/AboutPopup";
import { HelpPopup } from "./components/popups/HelpPopup";
import { PreferencesPopup } from "./components/popups/PreferencesPopup";
import { StorageView } from "./components/storage/StorageView";
import type { CommonProps } from "./components/Types";
import { useAntdTheme, useAntdToken } from "./context/AntdThemeContext";
import { useWindowStateSaver } from "./hooks/UseWindowStateListener";
import { useTranslate } from "./localization/Localization";
import { AppMenu } from "./menu/AppMenu";
import { AppMenuToolbar } from "./menu/AppMenuToolbar";
import { appMenuItems, type MenuKeys } from "./menu/MenuItems";
import { useNotify } from "./utilities/app/Notify";
import {
    exportStorage,
    loadSavedStorage,
    readPaliaStorage,
    type StorageSnapshot,
    toExportItems,
    toViewItems,
} from "./utilities/app/PaliaStorage";
import { type CustomCategory, useSettings, type ViewMode } from "./utilities/app/Settings";

type AppProps = CommonProps;
const osType = type();
const mobile = osType === "ios" || osType === "android";

/**
 * Renders the main application component.
 *
 * @return {JSX.Element} The rendered application component.
 */
const App = ({ className }: AppProps) => {
    const [aboutPopupVisible, setAboutPopupVisible] = React.useState(false);
    const [preferencesVisible, setPreferencesVisible] = React.useState(false);
    const [helpVisible, setHelpVisible] = React.useState(false);
    const [notificationContext, notification] = useNotify();

    // Report settings load/save failures to the user.
    const onSettingsError = React.useCallback(
        (error: Error | string | unknown) => {
            notification("error", error instanceof Error ? error : String(error), 10);
        },
        [notification]
    );

    const [settings, settingsLoaded, updateSettings, reloadSettings] = useSettings(undefined, onSettingsError);
    const [drawerVisible, setDrawerVisible] = React.useState(false);
    const { token } = useAntdToken();
    const { setStateSaverEnabled, restoreState, saveWindowState } = useWindowStateSaver(10_000);
    const { setTheme, updateBackround } = useAntdTheme();
    const [previewDarkMode, setPreviewDarkMode] = React.useState<boolean | null>(null);

    const windowStateRestored = React.useRef(false);

    React.useEffect(() => {
        if (settingsLoaded && settings !== null) {
            setStateSaverEnabled(settings.save_window_state);
            // Restore the saved window state only once on startup and only if the user wants it.
            // Restoring again on every settings change would make the window jump.
            if (!windowStateRestored.current) {
                windowStateRestored.current = true;
                if (settings.save_window_state) {
                    restoreState();
                }
            }
        }
    }, [restoreState, settingsLoaded, settings, setStateSaverEnabled]);

    const { translate, setLocale } = useTranslate();

    React.useEffect(() => {
        if (settings && setTheme) {
            void setLocale(settings.locale);
            setTheme(settings.dark_mode ? "dark" : "light");
        }
    }, [setLocale, setTheme, settings]);

    // The latest successfully read storage, shown even if a later read fails (e.g. the game was closed).
    const [snapshot, setSnapshot] = React.useState<StorageSnapshot | null>(null);
    // The latest read if it failed; cleared by a successful read.
    const [readError, setReadError] = React.useState<StorageSnapshot | null>(null);
    const [storageLoading, setStorageLoading] = React.useState(false);
    const groupByPrice = settings?.group_by_price ?? false;
    const viewItems = React.useMemo(
        () => (snapshot === null ? [] : toViewItems(snapshot, groupByPrice)),
        [groupByPrice, snapshot]
    );

    // Show the storage saved by the latest complete read until the user refreshes.
    React.useEffect(() => {
        loadSavedStorage()
            .then(saved => {
                if (saved !== null) {
                    // A refresh that finished before the saved copy loaded wins.
                    setSnapshot(current => current ?? saved);
                }
            })
            .catch(() => {
                // No saved storage to show; the user can still refresh.
            });
    }, []);

    // The storage is read only on the user's request (Refresh button, menu or F5).
    const refreshStorage = React.useCallback(() => {
        setStorageLoading(true);
        readPaliaStorage()
            .then(result => {
                if (result.error.length > 0) {
                    setReadError(result);
                } else {
                    setReadError(null);
                    setSnapshot(result);
                }
            })
            .catch((error: unknown) => {
                notification("error", error instanceof Error ? error : String(error), 10);
            })
            .finally(() => {
                setStorageLoading(false);
            });
    }, [notification]);

    // Saves the storage items as a JSON array to a file the user chooses.
    const exportItems = React.useCallback(async () => {
        if (viewItems.length === 0) {
            notification("info", translate("exportNothing"));
            return;
        }
        try {
            const path = await save({
                defaultPath: "palia-storage.json",
                filters: [{ name: "JSON", extensions: ["json"] }],
            });
            if (path === null) {
                return;
            }
            await exportStorage(path, toExportItems(viewItems));
            notification("success", translate("exportDone", undefined, { path }, false));
        } catch (error: unknown) {
            notification("error", translate("exportFailed", undefined, { error: String(error) }, false), 10);
        }
    }, [notification, translate, viewItems]);

    React.useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "F5") {
                e.preventDefault();
                if (!storageLoading) {
                    refreshStorage();
                }
            } else if (e.key === "F1") {
                e.preventDefault();
                setHelpVisible(true);
            }
        };
        globalThis.addEventListener("keydown", onKeyDown);
        return () => {
            globalThis.removeEventListener("keydown", onKeyDown);
        };
    }, [refreshStorage, storageLoading]);

    // The title bar closes the window with destroy(), which skips the close-requested event the window-state
    // plugin uses to record the final state (e.g. maximized), and on exit the destroyed window is gone. Save it first.
    const onClose = React.useCallback(async () => {
        await saveWindowState();
        return false;
    }, [saveWindowState]);

    const aboutPopupClose = React.useCallback(() => {
        setAboutPopupVisible(false);
    }, []);

    const helpPopupClose = React.useCallback(() => {
        setHelpVisible(false);
    }, []);

    const menuItems = React.useMemo(() => {
        return appMenuItems(translate);
    }, [translate]);

    const onMenuItemClick = React.useCallback(
        (key: unknown) => {
            const keyValue = key as MenuKeys;
            switch (keyValue) {
                case "refreshMenu": {
                    if (!storageLoading) {
                        refreshStorage();
                    }
                    break;
                }
                case "exportMenu": {
                    void exportItems();
                    break;
                }
                case "groupByPriceToggle": {
                    if (settings !== null) {
                        void updateSettings({ ...settings, group_by_price: !settings.group_by_price });
                    }
                    break;
                }
                case "exitMenu": {
                    void exit(0);
                    break;
                }
                case "aboutMenu": {
                    setAboutPopupVisible(true);
                    break;
                }
                case "helpContentsMenu": {
                    setHelpVisible(true);
                    break;
                }
                case "preferencesMenu": {
                    setPreferencesVisible(true);
                    break;
                }
                case "menuDrawer": {
                    setDrawerVisible(f => !f);
                    break;
                }
                default: {
                    break;
                }
            }
        },
        [exportItems, refreshStorage, settings, storageLoading, updateSettings]
    );

    const onPreferencesClose = React.useCallback(() => {
        setPreferencesVisible(false);
        void reloadSettings().then(reloaded => {
            setPreviewDarkMode(null);
            // Use the reloaded settings; the `settings` captured by this callback may be stale.
            if (reloaded !== null) {
                setTheme?.(reloaded.dark_mode ? "dark" : "light");
            }
        });
    }, [reloadSettings, setTheme]);

    // This effect occurs when the theme token has been changed and updates the
    // root and body element colors to match to the new theme.
    React.useEffect(() => {
        updateBackround?.(token);
    }, [token, updateBackround]);

    const toggleDarkMode = React.useCallback(
        (antdTheme: "light" | "dark") => {
            setTheme?.(antdTheme);
            setPreviewDarkMode(antdTheme === "dark");
        },
        [setTheme]
    );

    // Close the drawer when the user clicks outside of it
    const onCloseDrawer = React.useCallback(() => {
        setDrawerVisible(false);
    }, []);

    const onViewModeChange = React.useCallback(
        (viewMode: ViewMode) => {
            if (settings !== null) {
                void updateSettings({ ...settings, view_mode: viewMode });
            }
        },
        [settings, updateSettings]
    );

    const onCustomCategoriesChange = React.useCallback(
        (customCategories: CustomCategory[]) => {
            if (settings !== null) {
                void updateSettings({ ...settings, custom_categories: customCategories });
            }
        },
        [settings, updateSettings]
    );

    if (!settingsLoaded || settings === null) {
        return (
            <>
                {notificationContext}
                <div>Loading...</div>
            </>
        );
    }

    return (
        <>
            {notificationContext}
            {!mobile && (
                <StyledTitle //
                    title="Palia Storage Viewer"
                    onClose={onClose}
                    darkMode={previewDarkMode ?? settings.dark_mode ?? false}
                    maximizeTitle={translate("maximize")}
                    minimizeTitle={translate("minimize")}
                    closeTitle={translate("close")}
                />
            )}
            <AppMenuToolbar //
                mobile={mobile}
                menuItems={menuItems}
                onItemClick={onMenuItemClick}
                groupByPrice={groupByPrice}
                darkMode={previewDarkMode ?? settings.dark_mode ?? false}
            />
            <div //
                className={classNames(App.name, className)}
            >
                <StorageView //
                    snapshot={snapshot}
                    readError={readError}
                    items={viewItems}
                    loading={storageLoading}
                    onRefresh={refreshStorage}
                    viewMode={settings.view_mode}
                    onViewModeChange={onViewModeChange}
                    customCategories={settings.custom_categories}
                    onCustomCategoriesChange={onCustomCategoriesChange}
                    translate={translate}
                />
            </div>
            <AboutPopup //
                visible={aboutPopupVisible}
                onClose={aboutPopupClose}
                textColor="white"
            />
            <HelpPopup //
                visible={helpVisible}
                onClose={helpPopupClose}
            />
            {updateSettings && (
                <PreferencesPopup //
                    visible={preferencesVisible}
                    onClose={onPreferencesClose}
                    updateSettings={updateSettings}
                    settings={settings}
                    translate={translate}
                    toggleDarkMode={toggleDarkMode}
                />
            )}
            <Drawer //
                onClose={onCloseDrawer}
                open={drawerVisible}
                size="70%"
                closable={false}
            >
                <AppMenu //
                    className="AppMenu"
                    mode="inline"
                    items={menuItems}
                    onItemClick={onMenuItemClick}
                    darkMode={true}
                />
            </Drawer>
        </>
    );
};

const SyledApp = styled(App)`
    height: 100%;
    width: 100%;
    display: contents;
    .AppMenu {
        overflow: hidden;
    }
`;

export { SyledApp as App };
