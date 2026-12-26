#!/bin/bash
set -eu
cd "$(dirname "$0")"
args=(-O3 -std=c11 -ffp-contract=off -fno-fast-math -fno-math-errno -ffreestanding -nostdlib -DDRIVE_FREESTANDING)
api=(lab_panel lab_panel_status lab_panel_command lab_begin lab_buffer lab_put lab_start lab_step lab_pose lab_status lab_broken lab_attached lab_watch lab_wheel_contacts lab_fail lab_puncture lab_impulse lab_ray lab_field)
wasmflags=()
for a in "${api[@]}";do wasmflags+=("-Wl,--export=$a");done
cc="${CLANG:-clang}"
"$cc" --target=wasm32 "${args[@]}" -Wl,--export-memory -Wl,--no-entry "${wasmflags[@]}" world.c -o DriveLab.wasm
tmp=$(mktemp -d);trap 'rm -rf "$tmp"' EXIT
if [ "${1:-}" = "--windows" ];then
 "$cc" --target=x86_64-pc-windows-msvc "${args[@]}" -DDRIVE_EXPORTS -c world.c -o "$tmp/world.obj"
 "${LLD_LINK:-lld-link}" /dll /noentry /nodefaultlib /timestamp:0 /out:DriveLab.dll /implib:DriveLab.lib "$tmp/world.obj"
fi
if [ -f bundle.js ];then node bundle.js;fi
