#!/usr/bin/env bash
# 레포가 만들어졌는지 확인 → push → GitHub Pages 활성화 → 배포 상태 확인
set -e
REPO="kylee2329-cpu/paris-christmas"
cd "$(dirname "$0")/.."

if ! gh repo view "$REPO" >/dev/null 2>&1; then
  echo "REPO_MISSING: $REPO 가 아직 없습니다."
  exit 1
fi

git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$REPO.git"
git branch -M main
# 새 레포에 README가 먼저 생겼다면 덮어쓴다(이 레포는 이 앱 하나만 담는 용도)
git push -u origin main --force

if ! gh api "repos/$REPO/pages" >/dev/null 2>&1; then
  gh api -X POST "repos/$REPO/pages" \
    -f "source[branch]=main" -f "source[path]=/" >/dev/null
  echo "pages: created"
else
  gh api -X PUT "repos/$REPO/pages" \
    -f "source[branch]=main" -f "source[path]=/" >/dev/null
  echo "pages: updated"
fi

for i in $(seq 1 30); do
  s=$(gh api "repos/$REPO/pages" --jq .status 2>/dev/null || echo pending)
  echo "pages status: $s"
  [ "$s" = "built" ] && break
  sleep 10
done
echo "URL: https://kylee2329-cpu.github.io/paris-christmas/"
