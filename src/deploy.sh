#!/usr/bin/env bash
# 레포가 만들어졌는지 확인 → push → GitHub Pages 활성화 → 배포 URL 응답 확인
# 사용:  cd work/paris-christmas && ./src/deploy.sh
set -u
REPO="kylee2329-cpu/paris-christmas"
URL="https://kylee2329-cpu.github.io/paris-christmas/"
cd "$(dirname "$0")/.."

if ! gh repo view "$REPO" >/dev/null 2>&1; then
  echo "REPO_MISSING: $REPO 가 아직 없습니다. https://github.com/new?name=paris-christmas&visibility=public 에서 생성해 주세요."
  exit 1
fi

git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$REPO.git"
git branch -M main
# 새 레포에 README가 먼저 생겼다면 이 앱 내용으로 덮어쓴다(이 레포는 이 앱 하나만 담는 용도)
git push -u origin main --force || { echo "PUSH_FAILED"; exit 2; }
echo "PUSHED"

if gh api "repos/$REPO/pages" >/dev/null 2>&1; then
  gh api -X PUT "repos/$REPO/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null && echo "PAGES_UPDATED"
else
  if gh api -X POST "repos/$REPO/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1; then
    echo "PAGES_CREATED"
  else
    gh api -X POST "repos/$REPO/pages" -f "build_type=legacy" >/dev/null 2>&1 && echo "PAGES_CREATED_LEGACY" || echo "PAGES_FAILED"
  fi
fi

for i in $(seq 1 24); do
  status=$(gh api "repos/$REPO/pages" --jq .status 2>/dev/null || echo unknown)
  code=$(curl -s -o /tmp/paris_index.html -w '%{http_code}' "$URL")
  echo "try $i: pages=$status http=$code"
  if [ "$code" = "200" ] && grep -q "Noël à Paris" /tmp/paris_index.html 2>/dev/null; then
    echo "LIVE: $URL"
    exit 0
  fi
  sleep 10
done
echo "NOT_LIVE_YET: $URL (Pages 빌드가 아직 진행 중일 수 있습니다)"
exit 3
