#!/bin/sh
# Fetches the sample libraries the score is rendered with (about 1 GB, all CC0 or MIT) into pipeline/music/.samples. Nothing from here ships with the game except as rendered music.
# Also needed: Debian/Ubuntu package fluid-soundfont-gm (FluidR3, MIT) for choir and shehnai; python packages numpy scipy numba soundfile matplotlib; ffmpeg with libmp3lame.
set -e
D="${1:-$(dirname "$0")/.samples}"; mkdir -p "$D"; cd "$D"
get() { [ -d "$2" ] || git clone -q --depth 1 --filter=blob:none --no-checkout "https://github.com/$1" "$2"; git -C "$2" config gc.auto 0; git -C "$2" ls-tree -r --name-only HEAD | grep -E "$3" > "/tmp/$2.list"; git -C "$2" checkout HEAD --pathspec-from-file="/tmp/$2.list"; }
get sonic-pi-net/sonic-pi sonic-pi '^etc/samples/(README.md|tabla_)'
get sgossner/VCSL VCSL '^(LICENSE|README)|Anvil|Gong 1/|Darbuka|Didger|Ocean|Suspended Cymbal 1|Brake Drum'
get sgossner/VSCO-2-CE VSCO-2-CE '^(LICENSE|README)|Strings/(Cello|Viola|Violin) Section/(susvib|susVib|spic|Spic|trem|Trem)|Solo Contrabass/(SusVib|Spic|Trem)|F Horn/(sus|stac)|Tenor Trombone/(sus|stac)|Tuba/(sus|stac)|ethnic/giant|drums/bass'
echo "samples ready in $D"
