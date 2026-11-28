/**
 * Fails when the source code uses Windows APIs or access rights that could modify another process.
 *
 * Palia Storage Viewer only reads the game's memory. This check keeps it that way: it runs in CI
 * on every push and pull request, so a change that adds memory writing, code injection or
 * remote threads cannot be merged unnoticed.
 *
 * Usage: node scripts/check-read-only.mjs
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The directories with application source code. */
const scanDirs = ["src", "src-tauri/src", "src-tauri/examples", "src-tauri/build.rs", "src-tauri/Cargo.toml"];

/** File extensions to scan. */
const extensions = new Set([".rs", ".ts", ".tsx", ".js", ".mjs", ".toml"]);

/**
 * Forbidden identifiers: memory writing and protection changes, remote allocation, code
 * injection and thread hijacking, debugging another process, and access rights beyond reading.
 */
const forbidden = [
    "WriteProcessMemory",
    "NtWriteVirtualMemory",
    "ZwWriteVirtualMemory",
    "VirtualAllocEx",
    "VirtualAlloc2",
    "VirtualProtectEx",
    "NtProtectVirtualMemory",
    "VirtualFreeEx",
    "CreateRemoteThread",
    "CreateRemoteThreadEx",
    "NtCreateThreadEx",
    "RtlCreateUserThread",
    "QueueUserAPC",
    "NtQueueApcThread",
    "SetThreadContext",
    "SuspendThread",
    "OpenThread",
    "DebugActiveProcess",
    "SetWindowsHookEx",
    "LoadLibrary",
    "PROCESS_VM_WRITE",
    "PROCESS_VM_OPERATION",
    "PROCESS_CREATE_THREAD",
    "PROCESS_SET_INFORMATION",
    "PROCESS_DUP_HANDLE",
    "PROCESS_ALL_ACCESS",
    "THREAD_SET_CONTEXT",
    "Win32_System_LibraryLoader",
];

const pattern = new RegExp(`\\b(${forbidden.join("|")})\\b`);

/** Lists the files to scan under a file or directory. */
const listFiles = async target => {
    const full = path.join(root, target);
    try {
        const entries = await readdir(full, { withFileTypes: true, recursive: true });
        return entries
            .filter(e => e.isFile() && extensions.has(path.extname(e.name)))
            .map(e => path.join(e.parentPath, e.name));
    } catch (error) {
        if (error.code === "ENOTDIR") {
            return [full];
        }
        if (error.code === "ENOENT") {
            return [];
        }
        throw error;
    }
};

const files = (await Promise.all(scanDirs.map(listFiles))).flat();
const findings = [];
for (const file of files) {
    const lines = (await readFile(file, "utf8")).split(/\r?\n/);
    lines.forEach((line, index) => {
        const match = line.match(pattern);
        if (match) {
            findings.push(`${path.relative(root, file)}:${index + 1}: ${match[1]}`);
        }
    });
}

if (findings.length > 0) {
    console.error("The application must only read the game's memory. Forbidden API or access right found:");
    for (const finding of findings) {
        console.error(`  ${finding}`);
    }
    process.exit(1);
}
console.log(`Read-only check passed (${files.length} files scanned).`);
