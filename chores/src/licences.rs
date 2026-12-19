//! Group identical notices once, next to the engine that uses them.
//! The web build can then package them without needing a Rust toolchain
//! or access to the developer's Cargo registry.

use crate::{Outcome, seams};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

pub fn write(root: &Path, out: &Path) -> Outcome {
    let mut groups = BTreeMap::<String, BTreeSet<String>>::new();
    for package in seams::browser_dependencies(root)? {
        let name = format!("{} {}", package.name, package.version);
        let licence = package
            .license
            .ok_or_else(|| format!("missing licence for {name}"))?;
        let label = format!("{name} ({licence})");
        let dir = package
            .manifest_path
            .parent()
            .ok_or("missing crate directory")?;
        let error = |e| format!("cannot read notices for {name}: {e}");
        let mut found = false;
        for file in fs::read_dir(dir).map_err(error)? {
            let file = file.map_err(error)?;
            let filename = file.file_name().to_string_lossy().to_uppercase();
            if !["LICENSE", "LICENCE", "COPYING", "UNLICENSE", "NOTICE"]
                .iter()
                .any(|prefix| filename.starts_with(prefix))
                || !file.file_type().map_err(error)?.is_file()
            {
                continue;
            }
            let text = fs::read_to_string(file.path()).map_err(error)?;
            if !text.trim().is_empty() {
                found = true;
                groups
                    .entry(text.trim().replace("\r\n", "\n"))
                    .or_default()
                    .insert(label.clone());
            }
        }
        // Some crates declare their terms only in Cargo.toml.
        if !found {
            let note = match licence.as_str() {
                "CC0-1.0" => {
                    "CC0 1.0 Universal\nhttps://creativecommons.org/publicdomain/zero/1.0/"
                }
                "MIT OR Apache-2.0" | "Apache-2.0" => {
                    "Distributed under Apache-2.0. See LICENSE.txt in this build."
                }
                _ => return Err(format!("review the licence for {label} before release")),
            };
            groups.entry(note.to_owned()).or_default().insert(label);
        }
    }
    let mut output = String::from("ModeL4 browser engine and build dependencies\n");
    for (text, names) in groups {
        output.push_str("\n---\n\n");
        for name in names {
            output.push_str(&name);
            output.push('\n');
        }
        output.push('\n');
        output.push_str(&text);
        output.push('\n');
    }
    fs::write(out.join("engine-licences.txt"), output)
        .map_err(|e| format!("cannot write engine notices: {e}"))
}
