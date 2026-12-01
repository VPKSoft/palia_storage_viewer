//! Read-only access to another process' memory (Windows).
//!
//! Only `PROCESS_VM_READ | PROCESS_QUERY_INFORMATION` access is requested; nothing is ever
//! written into the target process.

use std::ffi::c_void;
use std::mem::{size_of, zeroed};

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Module32FirstW, Process32FirstW, Process32NextW, MODULEENTRY32W,
    PROCESSENTRY32W, TH32CS_SNAPMODULE, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Memory::{
    VirtualQueryEx, MEMORY_BASIC_INFORMATION, MEM_COMMIT, MEM_PRIVATE, PAGE_GUARD, PAGE_NOACCESS,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};

/// A process found by name.
#[derive(Debug, Clone)]
pub struct ProcessInfo {
    pub pid: u32,
    pub exe_name: String,
}

/// A committed, readable memory region of the target process.
#[derive(Debug, Clone, Copy)]
pub struct Region {
    pub base: u64,
    pub size: usize,
    pub private: bool,
}

/// An open, read-only handle to a process.
pub struct Process {
    handle: HANDLE,
    pub module_base: u64,
}

// The handle is only used for ReadProcessMemory/VirtualQueryEx, which are thread-safe.
unsafe impl Send for Process {}
unsafe impl Sync for Process {}

fn wide_to_string(wide: &[u16]) -> String {
    let len = wide.iter().position(|&c| c == 0).unwrap_or(wide.len());
    String::from_utf16_lossy(&wide[..len])
}

/// Finds the first running process whose executable name satisfies `predicate`.
pub fn find_process(predicate: impl Fn(&str) -> bool) -> Option<ProcessInfo> {
    running_processes()
        .into_iter()
        .find(|process| predicate(&process.exe_name))
}

/// Lists the running processes.
pub fn running_processes() -> Vec<ProcessInfo> {
    let mut result = Vec::new();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return result;
        }
        let mut entry: PROCESSENTRY32W = zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snapshot, &mut entry) != 0 {
            loop {
                result.push(ProcessInfo {
                    pid: entry.th32ProcessID,
                    exe_name: wide_to_string(&entry.szExeFile),
                });
                if Process32NextW(snapshot, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snapshot);
    }
    result
}

impl Process {
    /// Opens the process for reading and resolves its main module.
    pub fn open(pid: u32) -> Result<Self, String> {
        unsafe {
            let handle = OpenProcess(PROCESS_VM_READ | PROCESS_QUERY_INFORMATION, 0, pid);
            if handle.is_null() {
                return Err(format!(
                    "OpenProcess failed for PID {pid} (error {})",
                    std::io::Error::last_os_error()
                ));
            }

            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, pid);
            if snapshot == INVALID_HANDLE_VALUE {
                CloseHandle(handle);
                return Err(format!("Cannot enumerate the modules of PID {pid}"));
            }
            let mut module: MODULEENTRY32W = zeroed();
            module.dwSize = size_of::<MODULEENTRY32W>() as u32;
            let ok = Module32FirstW(snapshot, &mut module) != 0;
            CloseHandle(snapshot);
            if !ok {
                CloseHandle(handle);
                return Err(format!("Cannot read the main module of PID {pid}"));
            }

            Ok(Self {
                handle,
                module_base: module.modBaseAddr as u64,
            })
        }
    }

    /// Reads `buffer.len()` bytes from `address`. Returns `false` on a partial or failed read.
    pub fn read_into(&self, address: u64, buffer: &mut [u8]) -> bool {
        if address == 0 || buffer.is_empty() {
            return false;
        }
        let mut read = 0usize;
        let ok = unsafe {
            ReadProcessMemory(
                self.handle,
                address as *const c_void,
                buffer.as_mut_ptr() as *mut c_void,
                buffer.len(),
                &mut read,
            )
        };
        ok != 0 && read == buffer.len()
    }

    /// Reads `size` bytes from `address`.
    pub fn read_bytes(&self, address: u64, size: usize) -> Option<Vec<u8>> {
        let mut buffer = vec![0u8; size];
        self.read_into(address, &mut buffer).then_some(buffer)
    }

    pub fn read_u64(&self, address: u64) -> Option<u64> {
        let mut buffer = [0u8; 8];
        self.read_into(address, &mut buffer)
            .then(|| u64::from_le_bytes(buffer))
    }

    pub fn read_u32(&self, address: u64) -> Option<u32> {
        let mut buffer = [0u8; 4];
        self.read_into(address, &mut buffer)
            .then(|| u32::from_le_bytes(buffer))
    }

    pub fn read_i32(&self, address: u64) -> Option<i32> {
        self.read_u32(address).map(|v| v as i32)
    }

    pub fn read_u16(&self, address: u64) -> Option<u16> {
        let mut buffer = [0u8; 2];
        self.read_into(address, &mut buffer)
            .then(|| u16::from_le_bytes(buffer))
    }

    pub fn read_u8(&self, address: u64) -> Option<u8> {
        let mut buffer = [0u8; 1];
        self.read_into(address, &mut buffer).then_some(buffer[0])
    }

    /// Enumerates the committed, readable memory regions of the process.
    pub fn regions(&self) -> Vec<Region> {
        let mut result = Vec::new();
        let mut address = 0u64;
        unsafe {
            let mut info: MEMORY_BASIC_INFORMATION = zeroed();
            while VirtualQueryEx(
                self.handle,
                address as *const c_void,
                &mut info,
                size_of::<MEMORY_BASIC_INFORMATION>(),
            ) != 0
            {
                let base = info.BaseAddress as u64;
                if info.State == MEM_COMMIT
                    && info.Protect & (PAGE_GUARD | PAGE_NOACCESS) == 0
                    && info.Protect != 0
                {
                    result.push(Region {
                        base,
                        size: info.RegionSize,
                        private: info.Type == MEM_PRIVATE,
                    });
                }
                let next = base.saturating_add(info.RegionSize as u64);
                if next <= address || next >= 0x7FFF_FFFF_FFFF {
                    break;
                }
                address = next;
            }
        }
        result
    }

    /// Returns `true` while the process is still running.
    pub fn is_alive(&self) -> bool {
        // The PE header of the main module is readable for as long as the process exists.
        self.read_u16(self.module_base) == Some(0x5A4D)
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.handle);
        }
    }
}
