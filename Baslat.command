#!/bin/zsh
cd "${0:A:h}"
export PATH="$PWD/.runtime/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "Node.js 22.13 veya daha yeni bir sürüm kurmanız gerekiyor."
  read -r
  exit 1
fi
if [ ! -d dist ]; then
  npm run build || exit 1
fi
node server/index.mjs
