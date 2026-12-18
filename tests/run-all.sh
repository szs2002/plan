#!/usr/bin/env bash
# P1 回归测试一键执行脚本
#
# 依赖：Node.js 22+、Chromium（/opt/google/chrome/chrome 或设置 CHROME_PATH）、python3 可选
# jsdom 只装到临时目录，不写入仓库（仓库保持无 node_modules、无 package.json）
#
# 用法：
#   bash tests/run-all.sh              # 运行全部用例（逻辑 + 浏览器布局 + 音乐）
#   bash tests/run-all.sh logic        # 只跑 jsdom 逻辑用例
#   bash tests/run-all.sh browser      # 只跑 Chromium 布局与音乐用例
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPS_DIR="${P1_DEPS_DIR:-/tmp/plan-p1-deps}"
MODE="${1:-all}"

# 源码来源：优先使用仓库内解压目录 app/，否则从根目录压缩包临时解压
if [[ -z "${PLAN_APP_DIR:-}" ]]; then
  if [[ ! -f "$ROOT/app/index.html" ]]; then
    echo "[准备] 未找到 app/index.html，正在从 Open_shared_Trae_artifact.zip 解压到临时目录…"
    TMP_APP="$(mktemp -d /tmp/plan-app-XXXXXX)"
    unzip -q "$ROOT/Open_shared_Trae_artifact.zip" -d "$TMP_APP" \
      -x 'preview-*.png' '.trae-html-share-packages/*'
    export PLAN_APP_DIR="$TMP_APP"
  else
    export PLAN_APP_DIR="$ROOT/app"
  fi
fi

# jsdom 依赖（仅当未安装时安装到临时目录）
if [[ ! -d "$DEPS_DIR/node_modules/jsdom" ]]; then
  echo "[准备] 安装 jsdom 到临时目录 $DEPS_DIR"
  mkdir -p "$DEPS_DIR"
  (cd "$DEPS_DIR" && npm init -y >/dev/null 2>&1 && npm install jsdom@24 --no-audit --no-fund >/dev/null)
fi

export NODE_PATH="$DEPS_DIR/node_modules"
cd "$ROOT"

run_logic() {
  echo "== jsdom 逻辑用例 =="
  node --test --test-concurrency=1 \
    tests/specs/01-normalize.test.js \
    tests/specs/02-quick-parse.test.js \
    tests/specs/03-bulk-add.test.js \
    tests/specs/04-cross-day-undo.test.js \
    tests/specs/05-subtasks.test.js \
    tests/specs/06-week-stats.test.js
}

run_browser() {
  echo "== Chromium 布局与音乐用例 =="
  node --test --test-concurrency=1 \
    tests/specs/07-layout.test.js \
    tests/specs/08-music.test.js
}

FAILED=0
case "$MODE" in
  logic) run_logic || FAILED=1 ;;
  browser) run_browser || FAILED=1 ;;
  all) run_logic || FAILED=1; run_browser || FAILED=1 ;;
  *) echo "未知参数：$MODE（可选 all / logic / browser）" >&2; exit 2 ;;
esac

if [[ "$FAILED" -ne 0 ]]; then
  echo "== 存在失败用例，详见上方输出 ==" >&2
fi
exit "$FAILED"
