/**
 * Keeps the application's semantic version (https://semver.org) the same in every file that holds it.
 *
 * The version lives in package.json (the source of truth), package-lock.json, src-tauri/Cargo.toml
 * and Cargo.lock. src-tauri/tauri.conf.json reads it from package.json ("version": "../package.json").
 *
 * Usage:
 *   node scripts/version.mjs                    print the current version
 *   node scripts/version.mjs check              fail when the files disagree or the version is not valid semver
 *   node scripts/version.mjs bump <major|minor|patch>   (npm run bump-version -- minor)
 *   node scripts/version.mjs set <x.y.z[-pre]>          (npm run set-version -- 1.2.3)
 *
 * The release workflow (.github/workflows/release.yml) creates the tag v<version> and a GitHub
 * release when a version without a tag reaches the develop branch.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = (name) => path.join(root, name);

/** Semantic version 2.0.0 without build metadata (Tauri and the MSI bundler do not use it). */
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

const readText = (name) => readFile(file(name), "utf8");

/** Reads `version` from the [package] table of a Cargo.toml. */
const cargoPackage = (text) => {
    const table = text.match(/^\[package\]\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m)?.[1] ?? "";
    return {
        name: table.match(/^name\s*=\s*"([^"]*)"/m)?.[1],
        version: table.match(/^version\s*=\s*"([^"]*)"/m)?.[1],
    };
};

/** The regular expression for the version line of a package entry in Cargo.lock. */
const cargoLockEntry = (name) =>
    new RegExp(`(\\[\\[package\\]\\]\\r?\\nname = "${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\r?\\nversion = ")([^"]*)(")`);

const readVersions = async () => {
    const pkg = JSON.parse(await readText("package.json"));
    const lock = JSON.parse(await readText("package-lock.json"));
    const cargo = cargoPackage(await readText("src-tauri/Cargo.toml"));
    const cargoLock = (await readText("Cargo.lock")).match(cargoLockEntry(cargo.name ?? ""))?.[2];
    const tauriConf = JSON.parse(await readText("src-tauri/tauri.conf.json")).version;
    return { pkg, lock, cargo, cargoLock, tauriConf };
};

const check = async () => {
    const { pkg, lock, cargo, cargoLock, tauriConf } = await readVersions();
    const version = pkg.version;
    const errors = [];
    if (!semver.test(version ?? "")) {
        errors.push(`package.json: "${version}" is not a semantic version (x.y.z or x.y.z-prerelease).`);
    }
    const expect = (where, actual) => {
        if (actual !== version) {
            errors.push(`${where}: "${actual}" differs from package.json "${version}".`);
        }
    };
    expect("package-lock.json", lock.version);
    expect('package-lock.json packages[""]', lock.packages?.[""]?.version);
    expect("src-tauri/Cargo.toml", cargo.version);
    expect(`Cargo.lock (${cargo.name})`, cargoLock);
    if (tauriConf !== "../package.json") {
        errors.push(`src-tauri/tauri.conf.json: version must be "../package.json", found "${tauriConf}".`);
    }
    if (errors.length > 0) {
        for (const error of errors) {
            console.error(error);
        }
        console.error("Run `npm run set-version -- <version>` to make them agree.");
        process.exit(1);
    }
    console.log(`Version ${version} is consistent.`);
};

const setVersion = async (version) => {
    if (!semver.test(version)) {
        throw new Error(`"${version}" is not a semantic version (x.y.z or x.y.z-prerelease).`);
    }

    // JSON files keep their 4-space indent and LF line endings.
    const writeJson = async (name, update) => {
        const json = JSON.parse(await readText(name));
        update(json);
        await writeFile(file(name), `${JSON.stringify(json, null, 4)}\n`);
    };
    await writeJson("package.json", (json) => {
        json.version = version;
    });
    await writeJson("package-lock.json", (json) => {
        json.version = version;
        json.packages[""].version = version;
    });

    const cargoText = await readText("src-tauri/Cargo.toml");
    const { name } = cargoPackage(cargoText);
    const newCargo = cargoText.replace(
        /(^\[package\]\r?\n[\s\S]*?^version\s*=\s*")([^"]*)(")/m,
        (_, start, __, end) => `${start}${version}${end}`,
    );
    await writeFile(file("src-tauri/Cargo.toml"), newCargo);

    const lockText = await readText("Cargo.lock");
    const entry = cargoLockEntry(name);
    if (!entry.test(lockText)) {
        throw new Error(`Cargo.lock has no entry for the package "${name}".`);
    }
    await writeFile(
        file("Cargo.lock"),
        lockText.replace(entry, (_, start, __, end) => `${start}${version}${end}`),
    );

    console.log(`Version set to ${version}.`);
};

const bump = (version, part) => {
    const match = version.match(semver);
    if (!match) {
        throw new Error(`The current version "${version}" is not a semantic version.`);
    }
    const [major, minor, patch] = match.slice(1, 4).map(Number);
    const prerelease = match[4] !== undefined;
    switch (part) {
        case "major":
            return `${prerelease && minor === 0 && patch === 0 ? major : major + 1}.0.0`;
        case "minor":
            return `${major}.${prerelease && patch === 0 ? minor : minor + 1}.0`;
        case "patch":
            return `${major}.${minor}.${prerelease ? patch : patch + 1}`;
        default:
            throw new Error(`Unknown version part "${part}", use major, minor or patch.`);
    }
};

const [command, argument] = process.argv.slice(2);
try {
    switch (command) {
        case undefined:
            console.log((await readVersions()).pkg.version);
            break;
        case "check":
            await check();
            break;
        case "set":
            await setVersion(argument ?? "");
            break;
        case "bump":
            await setVersion(bump((await readVersions()).pkg.version, argument));
            break;
        default:
            throw new Error(`Unknown command "${command}", use check, set or bump.`);
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
