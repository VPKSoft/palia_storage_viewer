# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Windows Tauri 2 desktop app (Rust backend + React/TypeScript/antd frontend) that reads the player's storage from a running Palia client's memory **read-only** and shows it as searchable cards. It was created from a Tauri template. The Rust library crate is `tauri_app_lib`.

## Hard constraint: read-only

The app must never modify the game process. `scripts/check-read-only.mjs` (run in CI on every push/PR by `.github/workflows/read-only-guard.yml`) fails if `src`, `src-tauri/src`, `src-tauri/examples`, `build.rs` or `src-tauri/Cargo.toml` mention any forbidden identifier (`WriteProcessMemory`, `VirtualAllocEx`, `CreateRemoteThread`, `OpenThread`, `LoadLibrary`, `PROCESS_VM_WRITE`, `PROCESS_ALL_ACCESS`, `Win32_System_LibraryLoader`, …) — even in comments. The process is opened with only `PROCESS_VM_READ | PROCESS_QUERY_INFORMATION` (`src-tauri/src/palia/process.rs`). Do not add features that write memory, automate gameplay, or read beyond the player's own storage (world objects, other players).

## Workflow: changes only via pull requests

Introduce code changes only through pull requests. Never commit or push directly to `develop` (the default branch) or `main`: create a feature branch from `develop`, commit there, push it and open a PR against `develop`.

## Versioning and releases

Semantic versioning; `package.json` is the source of truth and `src-tauri/tauri.conf.json` has `"version": "../package.json"`. Change the version only with `scripts/version.mjs` (via the npm scripts below) so `package-lock.json`, `src-tauri/Cargo.toml` and `Cargo.lock` stay in sync — `version-check.yml` fails otherwise. `.github/workflows/release.yml` runs on pushes to `develop`: if the tag `v<version>` does not exist it builds the Windows bundles with `tauri-apps/tauri-action`, creates the tag and publishes the release with a signed `latest.json` (its `notes` are the generated release notes, passed as `releaseBody`) for the in-app updater (endpoint and public key in `plugins.updater` of `tauri.conf.json`). `bundle.createUpdaterArtifacts` is on, so a full `tauri build` needs `TAURI_SIGNING_PRIVATE_KEY` (+ `_PASSWORD`); without them use `npm run test-release`. So a feature PR that should ship also bumps the version (pre-1.0: minor for features, patch for fixes).

## Commands

```powershell
npm install                 # frontend deps
npm run tauri dev           # run the app (Vite on :1420 + Tauri)
npm run stop-dev            # stop a leftover Vite dev server of this project
npm run lint                # biome lint + format + check (CI uses `npx biome ci`)
npm run lint-fix            # apply Biome fixes
npm run check-read-only     # the read-only guard
npm run build               # tsc + vite build (frontend type check)
npm run test-release        # tauri build --no-bundle (no signing key needed)
npm run update-wiki-items   # regenerate src/data/wikiItems.json from paliawiki.org
npm run check-version       # package.json / package-lock.json / Cargo.toml / Cargo.lock agree on the version
npm run bump-version -- minor   # or major / patch; npm run set-version -- 1.2.3 sets it explicitly
./run-ci-checks.ps1 -SkipInstall -NoBundle   # run all CI checks locally
```

Stop `tauri dev` by closing the app window or with Ctrl+C. Killing the Tauri CLI's node process leaves Vite (and the app) running, and the next start fails with "Found another Vite dev process for this project"; `npm run stop-dev` stops that Vite. The VS Code "Tauri Development Debug" launch stops its background `ui:dev` Vite task through the `postDebugTask` `ui:dev:stop`.

Backend diagnostics without the UI (in `src-tauri`, needs Palia running):

```powershell
cargo run --release --example dump_storage
cargo run --release --example dump_storage -- --json out.json
cargo run --release --example dump_item_definitions -- --compare ../docs/item_definitions_baseline.json
```

`dump_item_definitions` lists every `VAL_ItemTypeDefinitionAsset` loaded in the client (asset name, display name, game category); with `--compare` it prints the definitions added to / removed from an earlier dump. The dump and baseline keep every definition; the comparison lists likely dev/debug ones (no display name, an untranslated `Snake_Case` name, or a marker such as `[DEV ONLY]`, `zTEMP`, `Debug`, `Test`, `TBD`; see `is_likely_dev`) separately, and `--hide-dev` leaves them out. After a new game client, compare against `docs/item_definitions_baseline.json` to find new items, then refresh the baseline with `--json ../docs/item_definitions_baseline.json`.

The only automated tests are the Rust unit tests of `merge.rs` (`cargo test --lib` in `src-tauri`; not run in CI). Biome only covers `src/**/*.ts(x)` (4-space indent, 120 columns, LF); Rust uses standard `cargo fmt`/`cargo clippy`. CI uses Node 26.

## Architecture

**Backend → frontend flow.** The frontend calls the Tauri command `read_palia_storage` (`src-tauri/src/lib.rs`) only when the user presses Refresh / F5. The command runs `palia::read_storage` on the blocking pool and returns a `StorageSnapshot` (serde `camelCase`). Its TypeScript mirror lives in `src/utilities/app/PaliaStorage.ts`; keep the two in sync when changing fields. A complete read (process found, no error, every pool fully loaded and consistent) is also saved to `last_storage.json` in the app data dir (`src-tauri/src/storage_cache.rs`); `load_saved_storage` returns it (with `cached: true`) so the app shows the last inventory on startup and keeps showing it when a later read fails because the game was closed. `export_storage` (`src-tauri/src/export.rs`) writes the File → Export entries (`toExportItems`: `{ name, inventory, starred_inventory }`, one per display name, storage and lockbox combined; the format follows the amount import of game-item-tracker, `docs/AMOUNT_IMPORT.md`, so keep the number fields named after its *Inventory* counter and *Starred* variant) to a path picked with the dialog plugin's save dialog. Other commands: `load_settings` / `save_settings` (`src-tauri/src/config.rs` ↔ `src/utilities/app/Settings.ts`); settings live in the app config dir, `%APPDATA%\net.vpksoft.paliastorageviewer`, which follows the `identifier` in `tauri.conf.json` (changing it orphans existing settings). `config.json` there is the only source of the settings: do not cache them in `localStorage`, because the WebView storage is per origin, so the dev (`http://localhost:1420`) and release (`http://tauri.localhost`) builds would each keep their own copy of the one shared file.

**Memory reader (`src-tauri/src/palia/`, Windows-only via `#[cfg(windows)]`; other platforms return an error snapshot):**
- `process.rs` — finds the `PaliaClient*-Win64-Shipping.exe` process, reads memory and enumerates regions.
- `unreal.rs` — minimal UE5 memory model. The FName pool and the UObject array are located by **scanning** (`locate_globals`), not hard-coded addresses. Only engine-level layouts (UObject, UStruct, FField/FProperty, UEnum, FText) are hard-coded constants at the top of the file.
- `mod.rs` — `scan` walks every object once to collect the reflection types in `TYPES`, all `StorageComponent` instances and loaded `VAL_ItemTypeDefinitionAsset`s; `resolve_offsets` resolves game-level field offsets **at runtime from reflection data**, so most game patches need no code changes. The local player's component is picked as the one with the most items. The scan result (`Session`) is cached in `PaliaState` and reused while the PID stays the same. `StoragePoolInfo.consistent` flags reads that raced with the game updating storage (the UI should suggest a retry). An incomplete pool is re-read for about 1.5 s (`READ_ATTEMPTS`); if it stays incomplete, `merge.rs` updates only the loaded items and keeps the others from the latest known storage, with the warning still shown. Such a merged snapshot is not saved to `last_storage.json`.
- `StorageItem.unlimited_storage` marks items that do not take space from the storage (the game counts them in `ItemCountUnlimited`). `UnlimitedStorageRule` in `mod.rs` rebuilds the game's native `VAL_ItemTypeDefinitionAsset::IsUnlimitedInStorage` (decoded from the client's code, so a patch may change it); `dump_storage` prints its totals next to the game's counters, which must match. The frontend's *No-space items* filter toggle hides them.
- Items are aggregated per pool (`Primary`/`Lockbox`) + asset name + star quality + ingredient value (`ItemMetaData.SellValueOfInputs`), so starred and normal stacks are separate entries. `toViewItems` merges the ingredient values again unless the *Group by price* toolbar toggle (`group_by_price` setting, default `false`) is on.

**Frontend.** `src/App.tsx` hosts the custom title bar, menu/toolbar (`src/menu/`) and `src/components/storage/StorageView.tsx` (cards, Fuse.js search over name/category/description, category/pool filters, sorting). `toViewItems` joins backend items with the bundled wiki catalog `src/data/wikiItems.json` by normalized display name (with the name tables `wikiNamesByAsset` / `wikiNamesByDisplayName` in `PaliaStorage.ts` for items named differently in the game, e.g. the treasure chest sizes); it falls back to the game category enum and a name derived from the asset name. The category filter is a `TreeSelect`: each wiki item carries `subcategories` (paths of wiki categories below its category, read from the Category:Items tree by the update script), and selecting a node matches the category or any sub-category path prefix. Custom categories (`custom_categories` setting, helpers in `src/utilities/app/CustomCategories.ts`) list item asset names, so an item keeps its game category and every pool/quality of it belongs; they are listed first in the tree with the key `custom:<id>` and a tag icon (game roots get a gamepad icon). The **Select** toggle in `StorageView` switches clicks from opening the wiki to selecting items for *Add to / Remove from category*; rename and delete are in `CustomCategoriesPopup`. Item images are hot-linked from paliawiki.org, not bundled.

**Scrollbars.** `src/styles.css` styles every scrollbar with `::-webkit-scrollbar` (WebView2 is Chromium): an 8 px rounded thumb, no track. Its colors come from the CSS variables `--scrollbar-thumb` / `--scrollbar-thumb-hover`, which `updateBackround` in `src/context/AntdThemeContext.tsx` sets on `<html>` from the antd tokens on every theme change (`colorPrimaryBorder`/`colorPrimary` light, `colorPrimaryActive`/`colorPrimaryHover` dark). antd's `--ant-*` variables are scoped to component classes, so they cannot be used here. An element with a standard `scrollbar-color`/`scrollbar-width` ignores `::-webkit-scrollbar` in Chromium; the stylesheet resets the one antd sets on tables.

**Updater.** Help → About uses `src/hooks/UseTauriUpdater.tsx`: the update is downloaded with progress first, then the user presses *Install and restart*. On Windows `update.install()` starts the NSIS installer and exits the app at once, so nothing after it runs in the frontend; the installer's own restart (`/R`) did not relaunch the app, so it is turned off (`restartAfterInstall: false`) and the command `schedule_relaunch_after_update` (`src-tauri/src/relaunch.rs`) copies the exe to `%TEMP%\psv_update_relauncher.exe` and starts it with `--relaunch-after-update` (handled first thing in `main.rs`). That watcher waits for the app to exit and for the exe's modification time to change, then starts it. It has a different file name because the installer closes every running `palia_storage_viewer.exe`. Do not use a hidden PowerShell script for this: Windows security blocks it with "Access is denied".

**Built-in help.** Help → Help (F1) opens `src/components/popups/HelpPopup.tsx`, which renders `src/help/<locale>/help.md` (bundled with `?raw`, English fallback) with `react-markdown` + `remark-gfm` and builds the table of contents from the `## ` headings. Screenshots go in `src/help/img/` (a file in `img/<locale>/` overrides the shared one) and are referenced by file name in the Markdown; a missing image shows a placeholder. Keep the help files of all locales in sync when the UI changes.

**Localization.** i18next with `en` and `fi`, each split into `ui.json`, `messages.json`, `settings.json` under `src/localization/`. Add new keys to every locale. The `rust_i18n_transform` tool is template tooling; the backend does not use rust-i18n currently.

**App icon.** The source is `src-tauri/icons/app-icon.svg` (copies in `src/img/app-icon.svg` for the title bar and `public/app-icon.svg` for the favicon). Regenerate the bundle icons with `npx tauri icon src-tauri/icons/app-icon.svg` and delete the generated `android/` and `ios/` folders.

**Data licensing.** `src/data/wikiItems.json` is CC BY-SA 4.0 (Palia Wiki contributors, see `src/data/LICENSE.md`); code is MIT.

**Palia Wiki move (December 2026).** The Palia Wiki moved from palia.wiki.gg to **paliawiki.org** (same CC BY-SA 4.0 license). The old host redirects, but use the new one: API `https://paliawiki.org/api.php`, pages `https://paliawiki.org/-/<Page_Title>`, images served from `https://wikis.cdn.nucleus.bot/paliawiki.org/thumb/…`. This repo was switched in PR #25 (update script, item links, help, UI texts, `LICENSE.md`).

The move also affects the export and the game-item-tracker templates built from the wiki:
- **Export names.** Items named differently in the game are matched through `wikiNamesByAsset` / `wikiNamesByDisplayName` in `PaliaStorage.ts`. Only the asset-name matches change the exported name: the treasure chests are exported per rarity (`Treasure Chest (Uncommon|Rare|Epic)`, also *Pirate* / *Ancient*; Small = Uncommon, Medium = Rare, Large = Epic, inferred from the sizes), and the nameless `DA_ItemType_Wallpaper_Pride` as `Prismatic Pride Wallpaper`. Display-name matches keep the in-game name in the export, so game-item-tracker (0.23.0+, VPKSoft/game-item-tracker#59) matches them through item **aliases** in its templates. When you add a `wikiNamesByDisplayName` entry, the template of that item needs the in-game name as an alias too (`scripts/PaliaGameNames.ts` in game-item-tracker).
- **Templates** (`game-item-tracker-data`, `P/Palia/`; build and publish steps in game-item-tracker's `AGENTS.md`). Republished from paliawiki.org: Plushies 1.2.0, Tints 1.1.0, Wallpapers 1.1.0 (aliases added, game-item-tracker-data#24) and 11 more with only the source changed (game-item-tracker-data#25). **Not republished**, because the new wiki is missing content; they still cite palia.wiki.gg:
  - Bugs 1.0.0: Enfield Moth and Flame Queen lose their descriptions.
  - Fish 1.2.1: Kestra Eel and Major Manta are missing.
  - Stickers 1.1.0: Chapaa roll! Sticker loses its image.
  - Zeki's Wondrous Machine 1.1.0: the Lucky Box page's Decor list is empty (86 → 40 items).

  Rebuild these once the wiki fills the gaps. Before publishing a rebuilt template, compare it with the published version by item id: no item may be removed and no non-empty field (description, image, attributes) may become empty. Re-encoded images (same 128×128 picture, new image id) are fine.
