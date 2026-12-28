sparrow (MIT) + jagua-rs 1.0.0 (MPL-2.0) compiled to WebAssembly. The built files are in public/nest/sparrow.
Needs Rust 1.97 with the wasm32 target, the sparrow v0.3.0 source in ../sparrow, and wasm-bindgen-cli 0.2.100.
  RUSTFLAGS='-C target-feature=+simd128' cargo build --release --target wasm32-unknown-unknown
  wasm-bindgen --target no-modules --out-dir out target/wasm32-unknown-unknown/release/nw.wasm
(On this machine also -C linker=/usr/lib/llvm-20/bin/wasm-ld.)
The spacing goes in the instance JSON as "min_item_separation"; strip_height = sheet height - 2*margin + 2*gap.
