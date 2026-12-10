//! Minimal, read-only Unreal Engine 5 memory model for the Palia client.
//!
//! The two engine globals (the FName pool and the UObject array) are located by scanning, so a
//! game patch that moves them does not break the reader. Game-level field offsets are resolved at
//! runtime from the engine's own reflection data; only engine-level layouts (UObject, FField,
//! FText) are hard coded below.

use std::cell::RefCell;
use std::collections::HashMap;

use super::process::Process;

// UObjectBase layout.
const UOBJECT_FLAGS: u64 = 0x08;
const UOBJECT_CLASS: u64 = 0x10;
const UOBJECT_NAME: u64 = 0x18;
const UOBJECT_HEADER_SIZE: usize = 0x28;
/// EObjectFlags::RF_ClassDefaultObject
const RF_CLASS_DEFAULT_OBJECT: u32 = 0x10;

// FUObjectItem layout inside the chunked object array.
const OBJECT_ITEM_SIZE: usize = 0x18;
const OBJECT_ITEM_OBJECT: usize = 0x08;
const OBJECTS_PER_CHUNK: usize = 65536;

// UStruct layout.
const USTRUCT_SUPER: u64 = 0x40;
const USTRUCT_CHILD_PROPERTIES: u64 = 0x50;
const USTRUCT_PROPERTIES_SIZE: u64 = 0x58;

// FField / FProperty layout.
const FFIELD_CLASS: u64 = 0x08;
const FFIELD_NEXT: u64 = 0x18;
const FFIELD_NAME: u64 = 0x20;
const FPROPERTY_OFFSET: u64 = 0x44;
/// FEnumProperty::Enum (after the UnderlyingProp pointer at 0x70).
const FENUMPROPERTY_ENUM: u64 = 0x78;
/// FByteProperty::Enum
const FBYTEPROPERTY_ENUM: u64 = 0x70;
/// FBoolProperty::ByteOffset and ByteMask (after FieldSize at 0x70, the end of FProperty); a bitfield `bool` lives in
/// the byte at `Offset + ByteOffset` and is set when `byte & ByteMask != 0`.
const FBOOLPROPERTY_BYTE_OFFSET: u64 = 0x71;
const FBOOLPROPERTY_BYTE_MASK: u64 = 0x72;

// UEnum layout in this build: parallel arrays of entry names (FName) and values (int64).
const UENUM_NAMES: u64 = 0x40;
const UENUM_VALUES: u64 = 0x48;
const UENUM_COUNT: u64 = 0x50;

/// The located engine globals of one process instance.
#[derive(Debug, Clone, Copy)]
pub struct Globals {
    /// The address of FNamePool (the block pointer array starts at +0x10).
    pub name_pool: u64,
    /// The address of FUObjectArray::ObjObjects (a FChunkedFixedUObjectArray).
    pub obj_objects: u64,
}

/// A reflected property of a UStruct.
#[derive(Debug, Clone)]
pub struct Property {
    pub address: u64,
    pub name: String,
    pub type_name: String,
    pub offset: u64,
}

/// The header of a UObject.
#[derive(Debug, Clone, Copy)]
pub struct ObjectHeader {
    pub flags: u32,
    pub class: u64,
    pub name_index: u32,
    pub name_number: u32,
}

impl ObjectHeader {
    pub fn is_default_object(&self) -> bool {
        self.flags & RF_CLASS_DEFAULT_OBJECT != 0
    }
}

pub struct Unreal<'a> {
    pub process: &'a Process,
    pub globals: Globals,
    names: RefCell<HashMap<u32, String>>,
}

fn u64_at(bytes: &[u8], offset: usize) -> u64 {
    u64::from_le_bytes(bytes[offset..offset + 8].try_into().unwrap())
}

fn u32_at(bytes: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes(bytes[offset..offset + 4].try_into().unwrap())
}

fn i32_at(bytes: &[u8], offset: usize) -> i32 {
    u32_at(bytes, offset) as i32
}

fn is_user_pointer(value: u64) -> bool {
    (0x10000..0x7FFF_FFFF_FFFF).contains(&value)
}

/// Returns the (virtual address, size) of the writable `.data` sections of the main module.
fn data_sections(process: &Process) -> Vec<(u64, usize)> {
    let Some(header) = process.read_bytes(process.module_base, 0x1000) else {
        return Vec::new();
    };
    let pe = u32_at(&header, 0x3C) as usize;
    if pe + 0x18 > header.len() || &header[pe..pe + 4] != b"PE\0\0" {
        return Vec::new();
    }
    let sections = u16::from_le_bytes([header[pe + 6], header[pe + 7]]) as usize;
    let optional_size = u16::from_le_bytes([header[pe + 20], header[pe + 21]]) as usize;
    let table = pe + 24 + optional_size;
    let mut result = Vec::new();
    for i in 0..sections {
        let entry = table + i * 40;
        if entry + 40 > header.len() {
            break;
        }
        let name = &header[entry..entry + 8];
        let virtual_size = u32_at(&header, entry + 8) as usize;
        let virtual_address = u32_at(&header, entry + 12) as u64;
        if name.starts_with(b".data") {
            result.push((process.module_base + virtual_address, virtual_size));
        }
    }
    result
}

/// Reads a memory range page by page; unreadable pages are left zeroed.
fn read_range_lenient(process: &Process, address: u64, size: usize) -> Vec<u8> {
    if let Some(bytes) = process.read_bytes(address, size) {
        return bytes;
    }
    let mut result = vec![0u8; size];
    for offset in (0..size).step_by(0x1000) {
        let len = (size - offset).min(0x1000);
        process.read_into(address + offset as u64, &mut result[offset..offset + len]);
    }
    result
}

/// Finds the first FNamePool block: an entry "None" directly followed by an entry "ByteProperty".
/// Each entry is a 2 byte header (length + flags + hash bits) followed by the characters.
fn find_first_name_block(process: &Process) -> Option<u64> {
    for region in process.regions() {
        if !region.private || region.size > 0x400_0000 {
            continue;
        }
        let Some(bytes) = process.read_bytes(region.base, region.size) else {
            continue;
        };
        let mut start = 0;
        while let Some(found) = find_subslice(&bytes[start..], b"None") {
            let at = start + found;
            if at >= 2
                && at + 4 + 2 + 12 <= bytes.len()
                && &bytes[at + 6..at + 18] == b"ByteProperty"
                && (u16::from_le_bytes([bytes[at - 2], bytes[at - 1]]) >> 6) == 4
            {
                return Some(region.base + (at - 2) as u64);
            }
            start = at + 1;
        }
    }
    None
}

fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

/// Locates the engine globals by scanning the process memory.
pub fn locate_globals(process: &Process) -> Result<Globals, String> {
    let sections = data_sections(process);
    if sections.is_empty() {
        return Err("The .data section of the game executable was not found".into());
    }
    let datas: Vec<(u64, Vec<u8>)> = sections
        .iter()
        .map(|&(address, size)| (address, read_range_lenient(process, address, size)))
        .collect();

    let block0 = find_first_name_block(process).ok_or("The FName pool was not found")?;
    let needle = block0.to_le_bytes();
    let mut name_pool = None;
    'outer: for (address, bytes) in &datas {
        let mut offset = 0;
        while offset + 8 <= bytes.len() {
            if bytes[offset..offset + 8] == needle && offset >= 0x10 {
                name_pool = Some(address + offset as u64 - 0x10);
                break 'outer;
            }
            offset += 8;
        }
    }
    let name_pool = name_pool.ok_or("The FName pool reference was not found")?;

    // FChunkedFixedUObjectArray { Objects**, PreAllocatedObjects*, MaxElements, NumElements, MaxChunks, NumChunks }
    let mut obj_objects = None;
    'search: for (address, bytes) in &datas {
        let mut offset = 0;
        while offset + 0x20 <= bytes.len() {
            let objects = u64_at(bytes, offset);
            let max_elements = i32_at(bytes, offset + 0x10);
            let num_elements = i32_at(bytes, offset + 0x14);
            let max_chunks = i32_at(bytes, offset + 0x18);
            let num_chunks = i32_at(bytes, offset + 0x1C);
            if is_user_pointer(objects)
                && (100_000..=10_000_000).contains(&max_elements)
                && num_elements > 1000
                && num_elements <= max_elements
                && num_chunks >= 1
                && num_chunks <= max_chunks
                && max_chunks <= 200
                && max_chunks
                    == (max_elements + OBJECTS_PER_CHUNK as i32 - 1) / OBJECTS_PER_CHUNK as i32
            {
                obj_objects = Some(address + offset as u64);
                break 'search;
            }
            offset += 8;
        }
    }
    let obj_objects = obj_objects.ok_or("The UObject array was not found")?;

    Ok(Globals {
        name_pool,
        obj_objects,
    })
}

impl<'a> Unreal<'a> {
    pub fn new(process: &'a Process, globals: Globals) -> Self {
        Self {
            process,
            globals,
            names: RefCell::new(HashMap::new()),
        }
    }

    /// Checks that the globals still describe a sane engine state.
    pub fn validate(&self) -> bool {
        self.name(0) == "None" && self.object_count() > 1000
    }

    /// Resolves an FName comparison index into a string.
    pub fn name(&self, index: u32) -> String {
        if let Some(cached) = self.names.borrow().get(&index) {
            return cached.clone();
        }
        let block = index >> 16;
        let offset = (index & 0xFFFF) as u64 * 2;
        let value = self
            .process
            .read_u64(self.globals.name_pool + 0x10 + block as u64 * 8)
            .and_then(|block_address| {
                let entry = block_address + offset;
                let header = self.process.read_u16(entry)?;
                let length = (header >> 6) as usize;
                let wide = header & 1 == 1;
                let bytes = self
                    .process
                    .read_bytes(entry + 2, if wide { length * 2 } else { length })?;
                Some(if wide {
                    let chars: Vec<u16> = bytes
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .map(|c| u16::from_le_bytes(*c))
                        .collect();
                    String::from_utf16_lossy(&chars)
                } else {
                    bytes.iter().map(|&b| b as char).collect()
                })
            })
            .unwrap_or_default();
        self.names.borrow_mut().insert(index, value.clone());
        value
    }

    /// Reads an FName (comparison index + number) at `address`.
    pub fn fname(&self, address: u64) -> String {
        let Some(bytes) = self.process.read_bytes(address, 8) else {
            return String::new();
        };
        self.fname_parts(u32_at(&bytes, 0), u32_at(&bytes, 4))
    }

    pub fn fname_parts(&self, index: u32, number: u32) -> String {
        let base = self.name(index);
        if number == 0 {
            base
        } else {
            format!("{base}_{}", number - 1)
        }
    }

    pub fn object_count(&self) -> usize {
        self.process
            .read_i32(self.globals.obj_objects + 0x14)
            .map(|n| n.max(0) as usize)
            .unwrap_or(0)
    }

    /// Returns the pointers of every live UObject.
    pub fn all_objects(&self) -> Vec<u64> {
        let count = self.object_count();
        let Some(chunk_table) = self.process.read_u64(self.globals.obj_objects) else {
            return Vec::new();
        };
        let mut result = Vec::with_capacity(count);
        let chunks = count.div_ceil(OBJECTS_PER_CHUNK);
        for chunk in 0..chunks {
            let Some(chunk_address) = self.process.read_u64(chunk_table + chunk as u64 * 8) else {
                continue;
            };
            let in_chunk = (count - chunk * OBJECTS_PER_CHUNK).min(OBJECTS_PER_CHUNK);
            let Some(items) = self
                .process
                .read_bytes(chunk_address, in_chunk * OBJECT_ITEM_SIZE)
            else {
                continue;
            };
            for i in 0..in_chunk {
                let object = u64_at(&items, i * OBJECT_ITEM_SIZE + OBJECT_ITEM_OBJECT);
                if object != 0 {
                    result.push(object);
                }
            }
        }
        result
    }

    /// Resolves a UObject by its internal index (as stored in an FWeakObjectPtr).
    pub fn object_by_index(&self, index: i32) -> Option<u64> {
        if index <= 0 || index as usize >= self.object_count() {
            return None;
        }
        let index = index as usize;
        let chunk_table = self.process.read_u64(self.globals.obj_objects)?;
        let chunk = self
            .process
            .read_u64(chunk_table + (index / OBJECTS_PER_CHUNK) as u64 * 8)?;
        let object = self.process.read_u64(
            chunk + ((index % OBJECTS_PER_CHUNK) * OBJECT_ITEM_SIZE + OBJECT_ITEM_OBJECT) as u64,
        )?;
        (object != 0).then_some(object)
    }

    pub fn header(&self, object: u64) -> Option<ObjectHeader> {
        let bytes = self.process.read_bytes(object, UOBJECT_HEADER_SIZE)?;
        Some(ObjectHeader {
            flags: u32_at(&bytes, UOBJECT_FLAGS as usize),
            class: u64_at(&bytes, UOBJECT_CLASS as usize),
            name_index: u32_at(&bytes, UOBJECT_NAME as usize),
            name_number: u32_at(&bytes, UOBJECT_NAME as usize + 4),
        })
    }

    pub fn object_name(&self, object: u64) -> String {
        self.fname(object + UOBJECT_NAME)
    }

    pub fn struct_size(&self, ustruct: u64) -> Option<u32> {
        self.process
            .read_i32(ustruct + USTRUCT_PROPERTIES_SIZE)
            .map(|v| v.max(0) as u32)
    }

    /// Lists the properties declared directly on `ustruct` (no super structs).
    pub fn own_properties(&self, ustruct: u64) -> Vec<Property> {
        let mut result = Vec::new();
        let mut field = self
            .process
            .read_u64(ustruct + USTRUCT_CHILD_PROPERTIES)
            .unwrap_or(0);
        while field != 0 && result.len() < 2000 {
            let class = self.process.read_u64(field + FFIELD_CLASS).unwrap_or(0);
            result.push(Property {
                address: field,
                name: self.fname(field + FFIELD_NAME),
                type_name: if class != 0 {
                    self.fname(class)
                } else {
                    String::new()
                },
                offset: self
                    .process
                    .read_i32(field + FPROPERTY_OFFSET)
                    .unwrap_or(0)
                    .max(0) as u64,
            });
            field = self.process.read_u64(field + FFIELD_NEXT).unwrap_or(0);
        }
        result
    }

    /// Finds a property by name on `ustruct` or any of its super structs.
    pub fn find_property(&self, ustruct: u64, name: &str) -> Option<Property> {
        let mut current = ustruct;
        let mut depth = 0;
        while current != 0 && depth < 32 {
            if let Some(found) = self
                .own_properties(current)
                .into_iter()
                .find(|p| p.name == name)
            {
                return Some(found);
            }
            current = self.process.read_u64(current + USTRUCT_SUPER).unwrap_or(0);
            depth += 1;
        }
        None
    }

    /// Returns the (byte offset, mask) of a `BoolProperty` within its owner, so its value is
    /// `byte & mask != 0` for the byte at the returned offset.
    pub fn bool_property_location(&self, property: &Property) -> Option<(u64, u8)> {
        if property.type_name != "BoolProperty" {
            return None;
        }
        let byte_offset = self
            .process
            .read_u8(property.address + FBOOLPROPERTY_BYTE_OFFSET)?;
        let mask = self
            .process
            .read_u8(property.address + FBOOLPROPERTY_BYTE_MASK)?;
        (mask != 0).then_some((property.offset + byte_offset as u64, mask))
    }

    /// Returns the value names of the enum used by an enum/byte property, indexed by value.
    pub fn property_enum_names(&self, property: &Property) -> HashMap<i64, String> {
        let enum_offset = match property.type_name.as_str() {
            "EnumProperty" => FENUMPROPERTY_ENUM,
            "ByteProperty" => FBYTEPROPERTY_ENUM,
            _ => return HashMap::new(),
        };
        let Some(uenum) = self
            .process
            .read_u64(property.address + enum_offset)
            .filter(|&e| e != 0)
        else {
            return HashMap::new();
        };
        // The pointers carry a tag in their lowest bit.
        let names = self.process.read_u64(uenum + UENUM_NAMES).unwrap_or(0) & !1;
        let values = self.process.read_u64(uenum + UENUM_VALUES).unwrap_or(0) & !1;
        let count = self.process.read_i32(uenum + UENUM_COUNT).unwrap_or(0);
        if names == 0 || values == 0 || !(1..=4096).contains(&count) {
            return HashMap::new();
        }
        let count = count as usize;
        let (Some(names), Some(values)) = (
            self.process.read_bytes(names, count * 8),
            self.process.read_bytes(values, count * 8),
        ) else {
            return HashMap::new();
        };
        (0..count)
            .map(|i| {
                let name = self.fname_parts(u32_at(&names, i * 8), u32_at(&names, i * 8 + 4));
                let short = name.rsplit("::").next().unwrap_or(&name).to_string();
                (u64_at(&values, i * 8) as i64, short)
            })
            .collect()
    }

    /// Reads an FString (TArray<TCHAR>) at `address`. Returns `None` unless it is a valid,
    /// null-terminated string.
    pub fn fstring(&self, address: u64) -> Option<String> {
        let bytes = self.process.read_bytes(address, 16)?;
        let data = u64_at(&bytes, 0);
        let count = i32_at(&bytes, 8);
        if !is_user_pointer(data) || !(1..=8192).contains(&count) {
            return None;
        }
        let raw = self.process.read_bytes(data, count as usize * 2)?;
        let chars: Vec<u16> = raw
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_le_bytes(*c))
            .collect();
        let (last, body) = chars.split_last()?;
        if *last != 0 || body.contains(&0) {
            return None;
        }
        Some(String::from_utf16_lossy(body))
    }

    /// Reads the display string of an FText at `address`.
    ///
    /// Two text data layouts are used by the game: one keeps the display FString inline at
    /// `TextData + 0x20`; the string table variant references an FStringTableEntry whose
    /// source string is at `+0x10`.
    pub fn ftext(&self, address: u64) -> Option<String> {
        let text_data = self
            .process
            .read_u64(address)
            .filter(|&p| is_user_pointer(p))?;
        if let Some(inline) = self.fstring(text_data + 0x20) {
            return Some(inline);
        }
        let reference = self
            .process
            .read_u64(text_data + 0x18)
            .filter(|&p| is_user_pointer(p))?;
        let entry = self
            .process
            .read_u64(reference + 0x20)
            .filter(|&p| is_user_pointer(p))?;
        self.fstring(entry + 0x10)
    }
}
