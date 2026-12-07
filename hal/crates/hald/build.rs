//! Puts a commit into `hald --version`: the last one to touch `hal/`, so hald
//! builds the same from two commits that differ only outside it. CI passes it in
//! as `HALD_COMMIT` (`cross` builds in a container with no `.git`); a checkout
//! asks git; a tarball has neither and gets the plain version.
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-env-changed=HALD_COMMIT");
    // A missing path would rebuild hald every time.
    if std::path::Path::new("../../../.git/HEAD").exists() {
        println!("cargo:rerun-if-changed=../../../.git/HEAD");
    }
    let commit = std::env::var("HALD_COMMIT")
        .ok()
        .or_else(|| {
            let out = Command::new("git")
                .args(["log", "-1", "--format=%h", "--abbrev=7", "--", "../.."])
                .output()
                .ok()?;
            out.status
                .success()
                .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
        })
        .map(|c| c.trim().chars().take(7).collect::<String>())
        .filter(|c| !c.is_empty() && c.chars().all(|ch| ch.is_ascii_hexdigit()));
    let version = env!("CARGO_PKG_VERSION");
    match commit {
        Some(c) => println!("cargo:rustc-env=HALD_VERSION={version} ({c})"),
        None => println!("cargo:rustc-env=HALD_VERSION={version}"),
    }
}
