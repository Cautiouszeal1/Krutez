#!/bin/sh
# Builds verify.wasm from verify.c. Needs clang and wasm-ld (LLVM 15 or newer).
set -e
cd "$(dirname "$0")"
clang --target=wasm32 -O2 -nostdlib -fno-builtin -Wall -Wextra -Wl,--no-entry \
  -Wl,--export=input -Wl,--export=output -Wl,--export=capacity -Wl,--export=sha256 -Wl,--export=sha256d \
  -Wl,--export=header -Wl,--export=tx -Wl,--export=merkle -Wl,--initial-memory=6291456 -Wl,--max-memory=6291456 \
  -o ../../verify.wasm verify.c
echo "built verify.wasm ($(wc -c < ../../verify.wasm) bytes)"
