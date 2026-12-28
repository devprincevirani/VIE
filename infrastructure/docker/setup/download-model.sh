#!/usr/bin/env bash
# Downloads the local AI models into $MODEL_DIR. Safe to run again: it continues a stopped download
# and skips files that are already complete.
set -euo pipefail

directory="${MODEL_DIR:-/models}"
# The exact version of the files, so every computer gets the same models.
source_url="https://huggingface.co/LiquidAI/LFM3-VL-2B-GGUF/resolve/1add221a5ea6c047fcf1eaaf2d247939d7cf8849"

download() {
  local name="$1" checksum="$2"
  local file="$directory/$name"
  if [ -f "$file" ]; then
    echo "The model file $name is already here."
    return
  fi

  complete() { echo "$checksum  $file.part" | sha256sum --check --status >/dev/null 2>&1; }
  # Checked first, because an earlier start may have stopped just after the download.
  if ! complete; then
    echo "Downloading $name. This happens only once."
    # A progress bar when someone is watching. A connection that stands still for a minute starts again.
    local progress=(--silent --show-error)
    if [ -t 2 ]; then progress=(--progress-bar); fi
    curl --fail "${progress[@]}" --location --retry 5 --retry-delay 3 --continue-at - \
      --speed-limit 1000 --speed-time 60 \
      --output "$file.part" "$source_url/$name"
    if ! complete; then
      rm -f "$file.part"
      echo "The file $name is damaged. Please start again." >&2
      exit 1
    fi
  fi
  chmod 644 "$file.part"
  mv "$file.part" "$file"
}

mkdir -p "$directory"
download LFM3-VL-2B-QAD-Q4_0.gguf 621c455376cb96a20891697deb9975c6fb47dd5ea98ed3ad1f3b7e8f24f0b1e6
download LFM3-VL-2B-Q8_0.gguf e138e54189a751d90ea8c0b236360490613ecd465d28d68fa6094d3db7fa6727
download mmproj-LFM3-VL-2B-Q8_0.gguf c5c5b58d544a18da919172d2d0368090ea1a4a351b6feb7f8a326a264a5918ab
echo "The local AI models are ready."
