#!/bin/sh
# Memasang biner `node` untuk CI. Pengganti actions/setup-node, yang mengunduh
# dan menyalin seluruh paket Node (npm, header, dokumentasi) selama 3-9 detik di
# tiap job karena Node 20 tidak ada di image runner. CI hanya butuh binernya.
#
# Versi dipatok persis dan dicek sha256-nya. Bila .nvmrc pindah versi mayor,
# skrip gagal sampai VERSION dan SHA di sini ikut diganti
# (https://nodejs.org/dist/v<versi>/SHASUMS256.txt).
set -eu

VERSION=20.20.2

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    ARCH=x64
    SHA=19e56f0825510207dd904f087fe52faa0a4eb6b2aab5f0ea7a33830d04888b8b
    ;;
  Linux-aarch64)
    ARCH=arm64
    SHA=47ef73d543ecf6eb19435f6c03a0ac4809b3bf0dd6b26c7c571efc2a6572a74d
    ;;
  *)
    echo "Platform $(uname -s)-$(uname -m) belum didukung skrip ini." >&2
    exit 1
    ;;
esac

wanted=$(tr -d 'v[:space:]' < .nvmrc)
case "$VERSION." in
  "$wanted".*) ;;
  *)
    echo ".nvmrc meminta Node $wanted, tetapi skrip ini memasang $VERSION." >&2
    exit 1
    ;;
esac

DEST="${RUNNER_TEMP:?}/node"
NAME="node-v$VERSION-linux-$ARCH"
mkdir -p "$DEST"
curl -fsSL --retry 3 --retry-all-errors "https://nodejs.org/dist/v$VERSION/$NAME.tar.gz" -o "$DEST/node.tgz"
echo "$SHA  $DEST/node.tgz" | sha256sum -c -
tar -xzf "$DEST/node.tgz" -C "$DEST" --strip-components=1 "$NAME/bin/node"
rm "$DEST/node.tgz"
"$DEST/bin/node" --version
echo "$DEST/bin" >> "$GITHUB_PATH"
