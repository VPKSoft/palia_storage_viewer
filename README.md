# Palia Storage Viewer

A Windows application that shows the player storage of a running [Palia](https://palia.com) client as searchable cards.

* The storage is read from the game client's memory **read-only** (the process is opened with `PROCESS_VM_READ` only and nothing is written). The read happens only when you press **Refresh** (toolbar, *File* menu or <kbd>F5</kbd>).
* Each card shows the item name, category, amount, stack count and description; click a card to open the item on the wiki.
* The search uses [Fuse.js](https://www.fusejs.io) over the item **name**, **category** and **description**, and can be combined with the category filter, the pool filter (storage / lockbox) and sorting.
* Item images and categories come from [palia.wiki.gg](https://palia.wiki.gg/wiki/Category:Items) (CC BY-SA 4.0). The catalog is bundled in `src/data/wikiItems.json`; regenerate it with `npm run update-wiki-items`.
* The engine globals are located by scanning and the game's field offsets are resolved from the engine's reflection data at runtime, so most game patches do not need code changes. `cargo run --release --example dump_storage` (in `src-tauri`) prints the storage to the console for diagnostics.

## Disclaimer

**Palia Storage Viewer is an unofficial fan project. It is not affiliated with, endorsed by or supported by the developers or publisher of Palia.** "Palia" and related names are trademarks of their respective owners and are used here only to describe what the application works with.

* Reading a game client's memory with a third-party program may be against the game's Terms of Service and could lead to action against your account, even when nothing is changed. Read the Terms of Service of Palia and **use this application at your own risk**. The authors accept no responsibility for any consequences of its use.
* The application only shows the player's own storage. It does not change the game, its memory, its files or its network traffic, and it does not automate anything in the game.
* Security software may warn about a program that reads another process's memory. Download releases only from this repository's [Releases](../../releases) page.

## Read-only by design

The application is, and will stay, read-only:

* The game process is opened with only `PROCESS_VM_READ | PROCESS_QUERY_INFORMATION` access ([process.rs](src-tauri/src/palia/process.rs)).
* There is no code for writing memory, injecting code, creating threads in or hooking the game.
* The [read-only guard](.github/workflows/read-only-guard.yml) runs on every push and pull request and fails when the code uses any Windows API or access right that could modify another process. Run it locally with `npm run check-read-only`.

Contributions that change the game's memory, automate gameplay or read data beyond the player's own storage (for example world objects or other players) will not be accepted.

## Versioning and releases

The application follows [semantic versioning](https://semver.org) (`MAJOR.MINOR.PATCH`). While the version is `0.x`, new features bump the minor version and fixes the patch version.

* The version is kept in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml` and `Cargo.lock`; `src-tauri/tauri.conf.json` reads it from `package.json`. Change it only with the version script so the files stay in sync:
  * `npm run bump-version -- minor` (or `major` / `patch`)
  * `npm run set-version -- 1.2.3`
  * `npm run check-version` checks that all files agree (also run in CI by [version-check.yml](.github/workflows/version-check.yml)).
* Bump the version in a pull request. When a version that has no `v<version>` tag yet reaches `develop`, the [release workflow](.github/workflows/release.yml) builds the Windows installers (MSI and NSIS setup) with [tauri-action](https://github.com/tauri-apps/tauri-action), creates the tag and publishes a GitHub release with generated release notes. A version with a pre-release part (`1.0.0-rc.1`) is published as a pre-release; note that the MSI bundler only accepts a numeric pre-release identifier (`1.0.0-1`).

## Licenses

* The source code is licensed under the [MIT License](LICENSE).
* The item catalog [`src/data/wikiItems.json`](src/data/wikiItems.json) (item names, categories, groups and descriptions) is derived from the [Palia Wiki](https://palia.wiki.gg) and is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) by the Palia Wiki contributors. See [src/data/LICENSE.md](src/data/LICENSE.md).
* Item images are not bundled. They are loaded from palia.wiki.gg when displayed and remain the property of their respective owners.

---

# Tauri + React + Vite + Typescript + antd + i18next + Tokio + Styled Components

This template should help get you started developing with [Tauri](https://tauri.app), [React](https://react.dev), [Vite](https://vitejs.dev), [Typescript](https://www.typescriptlang.org), [antd](https://ant.design), [i18next](https://www.i18next.com), [Styled Components](https://styled-components.com) and [Tokio](https://tokio.rs).

The template is for [Tauri version 2+](https://v2.tauri.app/), for the [Version 1 template here](https://github.com/VPKSoftOrg/tauri_react_vite_ts_script_antd_i18next_tokio_styled_v1).

## Recommended IDE Setup 1

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## Recommended IDE Setup 2

- [RustRover](https://www.jetbrains.com/rust/)

## To use this template
After GitHub *Use this template*:
1. CD into `change-name-owner-src`
2. Run NPM install: `npm i`
3. Run the replace script:

   `node ./index.js --copyright [your company/your name] --appName [the application name] --initialVersion [0.0.1] --appUrl [the main url for the application web site] --sourceUrl [the source code url for the application source] --manualDownloadUri [an url where the application may be downloaded] --shortDescription [A short one-line description of the application]`

   Example:
   
   `node ./index.js --copyright VPKSoft --appName MyNewApp --initialVersion 0.1.0 --appUrl https://www.vpksoft.net --sourceUrl https://github.com/VPKSoft/MyNewApp --manualDownloadUri https://github.com/VPKSoft/MyNewApp/releases/latest --shortDescription "An app for something"` 

## Debug instructions to RustRover or Visual Studio Code
* [Visual Studio Code](https://github.com/VPKSoftOrg/tauri_react_vite_ts_script_antd_i18next_tokio_styled_v2/wiki/Visual-Studio-Code:-Run-and-Debug)
* [RustRover](https://github.com/VPKSoftOrg/tauri_react_vite_ts_script_antd_i18next_tokio_styled_v2/wiki/RustRover:-Run-and-debug)

## Features
Support for extendable application preferences and a popup for the mentioned purpose:  
![image](https://github.com/VPKSoftOrg/tauri_react_vite_ts_script_antd_i18next_tokio_styled/assets/40712699/0dc7b4e9-401e-4ed5-ab8d-4ac21ec38e6a) ![image](https://github.com/VPKSoftOrg/tauri_react_vite_ts_script_antd_i18next_tokio_styled/assets/40712699/b13b78a1-970e-491e-ac61-b58881bf6d30)




Support for localization which is totally optional.

For backend localization see the [additional readme](./src/localization/rust_i18n_transform/README.md).

The window title bar is custom. E.g. it looks the same with different operation systems:
![image](https://github.com/user-attachments/assets/ccaaabb1-45f1-481c-9a85-386e3bf58b43)

Also with dark mode support:
![image](https://github.com/user-attachments/assets/eb5040c9-b7d4-42a3-ba34-78a15b737ffd)

The application running on mobile:

![image](https://github.com/user-attachments/assets/cde7b644-895c-44e0-9be3-fca852909ccf)
 ![image](https://github.com/user-attachments/assets/3062a9b4-15ec-4285-9bfb-3617abd96a24)
 

The drawer menu on mobile:

![image](https://github.com/user-attachments/assets/22e547a2-a65a-4ff0-a998-cb940990fa67)
 ![image](https://github.com/user-attachments/assets/875cd9fa-01ae-40ef-9152-e67fb93c4a95)






Customizable tool bar and menu with React(antd) components.
