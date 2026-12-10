#!/bin/bash
# Publishes /downloads/athr-site to GitHub Pages for athrd559-dot.
# Usage: bash deploy.sh <path-to-file-holding-the-token>
set -euo pipefail

TOKEN_FILE="${1:?need the token file path}"
TOKEN="$(cat "$TOKEN_FILE")"
OWNER="athrd559-dot"
REPO="athr-office"
API="https://api.github.com"

code=$(curl -s -o /tmp/gh-repo.json -w '%{http_code}' \
    -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
    "$API/repos/$OWNER/$REPO")
echo "repo check: $code"

if [ "$code" = "404" ]; then
    curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
        "$API/user/repos" \
        -d "{\"name\":\"$REPO\",\"private\":false,\"has_issues\":false,\"has_wiki\":false,\"description\":\"Athr virtual office app\"}" \
        -o /tmp/gh-create.json -w 'create: %{http_code}\n'
else
    echo "repo exists"
fi

cd /downloads/athr-site
rm -rf .git
git init -q -b main
git add -A
git -c user.name="Athr" -c user.email="athrd559-dot@users.noreply.github.com" commit -qm "Athr virtual office app"
git remote add origin "https://x-access-token:$TOKEN@github.com/$OWNER/$REPO.git"
if git push -q -f origin main 2>/tmp/gh-push.err; then
    echo "push: ok"
else
    echo "push failed"
    sed -e "s/x-access-token:[^@]*@/x-access-token:***@/g" /tmp/gh-push.err | tail -5
    exit 1
fi
git remote set-url origin "https://github.com/$OWNER/$REPO.git"

curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
    "$API/repos/$OWNER/$REPO/pages" \
    -d '{"source":{"branch":"main","path":"/"}}' -o /tmp/gh-pages.json -w 'pages: %{http_code}\n'
head -c 400 /tmp/gh-pages.json; echo
echo "site: https://$OWNER.github.io/$REPO/"
