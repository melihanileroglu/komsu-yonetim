#!/bin/zsh
cd "${0:A:h}"
export PATH="$PWD/.runtime/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "Node.js 22.13 veya daha yeni bir sürüm kurmanız gerekiyor."
  read -r
  exit 1
fi
if [ ! -f dist/index.html ] || [ -n "$(find src index.html -newer dist/index.html 2>/dev/null | head -1)" ]; then
  npm run build || exit 1
fi
node scripts/demo.mjs
