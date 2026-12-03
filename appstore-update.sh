#!/usr/bin/env bash
# ==============================================================================
# AppStore 安全发布脚本 v2 —— 隔离构建 / 原子切换 / 健康自检 / 自动回滚
#
# 旧脚本的三个致命点：
#   1. 直接在线上目录执行 next build。构建峰值 1.6GB+，这台 2.9G 的机器上会与
#      线上 Node、nginx 抢内存，内核 OOM 随机杀掉进程，访客看到 502。
#   2. 构建被 OOM 杀掉后 .next 停在半成品（缺 BUILD_ID），脚本再重启服务，
#      服务直接崩溃循环，502 一直持续到下次手工重建。
#   3. 新版本构建成功但自身有问题时没有回滚路径，只能 git revert 重来。
#
# 新架构：
#   ① 构建与线上目录物理隔离：源码复制到 /root/.appstore-builds/<时间戳>/，
#      在独立 systemd scope 里带 MemoryHigh/MemoryMax/MemorySwapMax 构建。超限只会
#      终止构建自身，线上进程、nginx、SQLite 都不受影响。暂存目录放在仓库外，
#      避免 Turbopack 把工作区根推断成整个仓库、连带扫描 storage/.builds。
#   ② .next 改为软链接，指向构建产物。发布 = 原子改链，
#      不搬运、不删除线上产物，旧版本在新版本健康确认前一直可用。
#   ③ 重启前写入 systemd drop-in（MemoryMax + OOMScoreAdjust + Restart=always），
#      给运行时上内存天花板；重启后轮询 /api/health，连续失败自动把软链切回
#      上一个可用产物并重启，不再出现「半成品 .next + 崩溃循环」。
#   ④ 保留最近 3 个可用产物，`--rollback` 一键回退；旧构建目录与构建日志自动清理。
#
# 用法（在仓库根目录执行；脚本随 git pull 自动更新，无需单独拷贝）：
#   bash appstore-update.sh              # 拉代码 → 按需装依赖/迁移 → 构建 → 发布
#   bash appstore-update.sh --force      # 代码没变也强制重新构建
#   bash appstore-update.sh --rollback   # 切回上一个可用产物并重启
#   bash appstore-update.sh --no-pull    # 跳过 git pull（代码已手工就位）
#
# 可覆盖的环境变量：
#   APP_DIR  /root/www/AppStore      服务目录（必须是 git 工作树）
#   SERVICE  appstore                systemd 服务名
#   PORT     3000                    健康检查端口
#   KEEP_BUILDS 3                    保留的可用产物数量
#   BUILD_HEAP_MB 1400               构建时 V8 堆上限（内存小的机器可调低）
#   APPLY_SYSTEMD_HARDENING 1        是否自动写入运行时内存限制
# ==============================================================================

set -uo pipefail
umask 022
# 以 systemd 瞬态服务运行时不带 HOME，git/npm/prisma 都依赖它
export HOME="${HOME:-/root}"

APP_DIR="${APP_DIR:-/root/www/AppStore}"
SERVICE="${SERVICE:-appstore}"
PORT="${PORT:-3000}"
HEALTH_PATH="${HEALTH_PATH:-/api/health}"
HEALTH_URL="http://127.0.0.1:${PORT}${HEALTH_PATH}"
STAGE_ROOT="${STAGE_ROOT:-/root/.appstore-builds}"
KEEP_BUILDS="${KEEP_BUILDS:-3}"
BUILD_HEAP_MB="${BUILD_HEAP_MB:-}"
BUILD_SWAP_MAX="${BUILD_SWAP_MAX:-}"
APPLY_SYSTEMD_HARDENING="${APPLY_SYSTEMD_HARDENING:-1}"

FORCE=0
ROLLBACK=0
PULL=1

log()  { printf '%s\n' "$*"; }
step() { printf '\n▶ %s\n' "$*"; }
ok()   { printf '  ✓ %s\n' "$*"; }
warn() { printf '  ⚠ %s\n' "$*"; }
die()  { printf '\n❌ %s\n' "$*" >&2; exit 1; }

for arg in "$@"; do
  case "$arg" in
    --force)    FORCE=1 ;;
    --rollback) ROLLBACK=1 ;;
    --no-pull)  PULL=0 ;;
    -h|--help)  sed -n '2,40p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *)          die "未知参数：$arg（可用：--force / --rollback / --no-pull）" ;;
  esac
done

cd "$APP_DIR" 2>/dev/null || die "目录不存在：$APP_DIR"

# 部署互斥锁：两个脚本同时构建会把内存翻倍，必须串行
exec 9>"$APP_DIR/.deploy.lock"
if command -v flock >/dev/null 2>&1; then
  flock -n 9 || die "已有部署任务在执行（锁：$APP_DIR/.deploy.lock）"
else
  warn "系统缺少 flock，跳过并发保护"
fi

mkdir -p "$APP_DIR/logs"
TS=$(date +%Y%m%d-%H%M%S)

echo "═══════════════════════════════════════"
echo " AppStore 发布  $(date '+%Y-%m-%d %H:%M:%S')"
echo "═══════════════════════════════════════"

IS_ROOT=0
[ "$(id -u)" -eq 0 ] && IS_ROOT=1

# ---------------------------------------------------------------- 0. 环境预检
step "环境预检"

# 非交互 SSH 的 PATH 通常不含 nvm，先补常见 Node 安装位置
if ! command -v node >/dev/null 2>&1; then
  for d in "${HOME:-/root}"/.nvm/versions/node/*/bin /usr/local/node/bin /usr/local/bin; do
    if [ -x "$d/node" ]; then
      PATH="$d:$PATH"
      export PATH
      break
    fi
  done
fi

for c in git node npm curl awk find; do
  command -v "$c" >/dev/null 2>&1 || die "缺少命令：$c"
done

command -v systemctl >/dev/null 2>&1 || die "缺少 systemctl，当前不是 systemd 环境"
systemctl cat "$SERVICE" >/dev/null 2>&1 || die "systemd 服务不存在：$SERVICE"

MEM_TOTAL_MB=$(awk '/^MemTotal:/{printf "%d", $2/1024}' /proc/meminfo)
SWAP_TOTAL_MB=$(awk '/^SwapTotal:/{printf "%d", $2/1024}' /proc/meminfo)

# swap 不足时自动补一块，避免构建把整机拖进 OOM
if [ "${SWAP_TOTAL_MB:-0}" -lt 1024 ]; then
  if [ "$IS_ROOT" -eq 1 ]; then
    FREE_MB=$(df -Pm / | awk 'NR==2{print $4}')
    if [ "${FREE_MB:-0}" -ge 3600 ]; then
      step "swap 仅 ${SWAP_TOTAL_MB}MB，自动创建 3G /swapfile"
      fallocate -l 3G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=3072 status=none
      chmod 600 /swapfile
      mkswap /swapfile >/dev/null
      swapon /swapfile || die "swapon 失败"
      grep -qE '^\s*/swapfile\s' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
      SWAP_TOTAL_MB=$(awk '/^SwapTotal:/{printf "%d", $2/1024}' /proc/meminfo)
      ok "swap 已创建：${SWAP_TOTAL_MB}MB（已写入 /etc/fstab）"
    else
      warn "根分区仅剩 ${FREE_MB}MB，无法创建 3G swap；构建有被 OOM 终止的风险"
    fi
  else
    warn "swap 仅 ${SWAP_TOTAL_MB}MB 且非 root，无法自动创建；建议先手动加 2-3G swap"
  fi
else
  ok "swap ${SWAP_TOTAL_MB}MB"
fi

SWAP_TOTAL_MB=$(awk '/^SwapTotal:/{printf "%d", $2/1024}' /proc/meminfo)
FREE_MB=$(df -Pm "$APP_DIR" | awk 'NR==2{print $4}')
[ "${FREE_MB:-0}" -ge 1500 ] || die "磁盘剩余 ${FREE_MB}MB，构建至少需要 1500MB"
ok "内存 ${MEM_TOTAL_MB}MB / swap ${SWAP_TOTAL_MB}MB / 磁盘剩余 ${FREE_MB}MB"

# 构建内存上限：不得超过物理内存的 60%，留出空间给线上进程与内核
BUILD_MEM_MAX=$(( MEM_TOTAL_MB * 60 / 100 ))
[ "$BUILD_MEM_MAX" -lt 1200 ] && BUILD_MEM_MAX=1200
[ "$BUILD_MEM_MAX" -gt 2560 ] && BUILD_MEM_MAX=2560
# 高水位贴近硬上限：过低会触发持续回收，把构建拖进 swap 抖动（2C2G 机器上实测 10 分钟仍未完成）
BUILD_MEM_HIGH=$(( BUILD_MEM_MAX * 95 / 100 ))

# V8 堆默认按物理内存 40% 估算（2.9G → 1188MB），既够 Turbopack 构建又压低 swap 抖动
if [ -z "$BUILD_HEAP_MB" ]; then
  BUILD_HEAP_MB=$(( MEM_TOTAL_MB * 40 / 100 ))
  [ "$BUILD_HEAP_MB" -lt 768 ] && BUILD_HEAP_MB=768
fi
[ "$BUILD_HEAP_MB" -gt 1400 ] && BUILD_HEAP_MB=1400
if [ "$BUILD_HEAP_MB" -ge "$BUILD_MEM_MAX" ]; then
  BUILD_HEAP_MB=$(( BUILD_MEM_MAX - 256 ))
fi
# swap 上限不超过实际 swap 的 2G，避免构建把整机 swap 打满导致 SSH 与线上服务被拖死
if [ -z "$BUILD_SWAP_MAX" ]; then
  BUILD_SWAP_MAX=$(( SWAP_TOTAL_MB < 2048 ? SWAP_TOTAL_MB : 2048 ))
  [ "$BUILD_SWAP_MAX" -lt 512 ] && BUILD_SWAP_MAX=512
fi
ok "构建限额：堆 ${BUILD_HEAP_MB}MB / cgroup ${BUILD_MEM_MAX}MB（高水位 ${BUILD_MEM_HIGH}MB）+ swap ${BUILD_SWAP_MAX}MB"

# systemd scope 可用性探测（同时验证 swap 限制是否被内核支持）
USE_SCOPE=0
SCOPE_SWAP=0
if [ "$IS_ROOT" -eq 1 ] && command -v systemd-run >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  if systemd-run --scope --quiet -p MemoryMax=64M -p MemorySwapMax=64M -- true >/dev/null 2>&1; then
    USE_SCOPE=1
    SCOPE_SWAP=1
  elif systemd-run --scope --quiet -p MemoryMax=64M -- true >/dev/null 2>&1; then
    USE_SCOPE=1
  fi
fi
if [ "$USE_SCOPE" -eq 1 ]; then
  ok "构建将在独立 systemd scope 中执行（内存超限只杀构建）"
else
  warn "systemd scope 不可用，构建退回 nice 低优先级（失去内存隔离）"
fi

# 构建前先给线上服务上内存与 OOM 保护，避免构建压力反噬
if [ "$APPLY_SYSTEMD_HARDENING" = "1" ] && [ "$IS_ROOT" -eq 1 ]; then
  RT_MEM_MAX=$(( MEM_TOTAL_MB * 35 / 100 ))
  [ "$RT_MEM_MAX" -lt 512 ] && RT_MEM_MAX=512
  [ "$RT_MEM_MAX" -gt 1024 ] && RT_MEM_MAX=1024
  RT_MEM_HIGH=$(( RT_MEM_MAX * 80 / 100 ))
  DROPIN="/etc/systemd/system/${SERVICE}.service.d/memory.conf"
  CONTENT="# 由 appstore-update.sh 自动生成：给运行时上内存天花板，避免整机 OOM 波及 nginx
[Service]
Restart=always
RestartSec=2
MemoryHigh=${RT_MEM_HIGH}M
MemoryMax=${RT_MEM_MAX}M
OOMScoreAdjust=-800"
  if [ ! -f "$DROPIN" ] || [ "$(cat "$DROPIN")" != "$CONTENT" ]; then
    mkdir -p "$(dirname "$DROPIN")"
    printf '%s\n' "$CONTENT" > "$DROPIN"
    systemctl daemon-reload
    ok "运行时内存限制已写入（MemoryMax=${RT_MEM_MAX}M，OOM 权重 -800）"
  else
    ok "运行时内存限制已是最新（MemoryMax=${RT_MEM_MAX}M）"
  fi
fi

# 在受控 scope 中执行一条命令，日志落盘；返回命令退出码
run_guarded() {
  local logfile=$1
  local cmd=$2
  if [ "$USE_SCOPE" -eq 1 ]; then
    local props=(-p "MemoryHigh=${BUILD_MEM_HIGH}M" -p "MemoryMax=${BUILD_MEM_MAX}M")
    [ "$SCOPE_SWAP" -eq 1 ] && props+=(-p "MemorySwapMax=${BUILD_SWAP_MAX}M")
    systemd-run --scope --quiet "${props[@]}" -- bash -c "$cmd" >"$logfile" 2>&1
  else
    nice -n 10 bash -c "$cmd" >"$logfile" 2>&1
  fi
}

# ---------------------------------------------------------------- 1. 回滚模式
list_release_targets() {
  find "$STAGE_ROOT" -mindepth 2 -maxdepth 2 -name .next 2>/dev/null | while read -r p; do
    printf '%s\t%s\n' "$(stat -c %Y "$p" 2>/dev/null || echo 0)" "$p"
  done | sort -rn | cut -f2-
}

promote_link() {
  local rel=$1
  ln -sfn "$rel" "$APP_DIR/.next.tmp"
  mv -Tf "$APP_DIR/.next.tmp" "$APP_DIR/.next"
}

wait_health() {
  local timeout=$1 start=$SECONDS code
  while [ $((SECONDS - start)) -lt "$timeout" ]; do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$HEALTH_URL" 2>/dev/null || true)
    [ "$code" = "200" ] && return 0
    sleep 2
  done
  return 1
}

rollback_to_previous() {
  local cur prev rel
  cur=$(readlink -f "$APP_DIR/.next" 2>/dev/null || true)
  prev=""
  while read -r p; do
    [ "$(readlink -f "$p" 2>/dev/null)" = "$cur" ] && continue
    prev=$p
    break
  done < <(list_release_targets)
  [ -n "$prev" ] || return 1
  rollback_to_target "$prev"
}

# 把 .next 切到指定目标（绝对路径或相对 APP_DIR）并重启验证
rollback_to_target() {
  local rel=$1 target
  [ -n "$rel" ] || return 1
  case "$rel" in
    /*) target=$rel ;;
    *)  target="$APP_DIR/$rel" ;;
  esac
  [ -e "$target" ] || return 1
  warn "回滚到 $target"
  promote_link "$target"
  systemctl restart "$SERVICE"
  if wait_health 90; then
    readlink "$APP_DIR/.next" > "$STAGE_ROOT/.last-good" 2>/dev/null || true
    return 0
  fi
  return 1
}

# 显式 --rollback：优先回到最近一次通过健康检查的产物
rollback_explicit() {
  local cur rel
  cur=$(readlink "$APP_DIR/.next" 2>/dev/null || true)
  if [ -f "$STAGE_ROOT/.last-good" ]; then
    rel=$(cat "$STAGE_ROOT/.last-good")
    if [ -n "$rel" ] && [ "$rel" != "$cur" ]; then
      rollback_to_target "$rel" && return 0
    fi
  fi
  rollback_to_previous
}

if [ "$ROLLBACK" -eq 1 ]; then
  step "回滚到上一个可用产物"
  if rollback_explicit; then
    ok "回滚完成，服务健康"
    echo "═══════════════════════════════════════"
    exit 0
  fi
  die "没有可回滚的产物，或回滚后健康检查失败"
fi

# ---------------------------------------------------------------- 2. 拉取代码
step "同步代码"
BEFORE=$(git rev-parse HEAD)
if [ "$PULL" -eq 1 ]; then
  git pull --ff-only 2>&1 | tail -3
  [ "${PIPESTATUS[0]}" -eq 0 ] || die "git pull 失败（可能有本地改动），已中止"
fi
AFTER=$(git rev-parse HEAD)
CHANGED=$(git diff --name-only "$BEFORE" "$AFTER" || true)

if [ "$BEFORE" = "$AFTER" ] && [ "$FORCE" -eq 0 ] && [ -e "$APP_DIR/.next" ] && [ -d "$APP_DIR/node_modules" ]; then
  if wait_health 8; then
    # 首次运行：把旧的 .next 实体目录迁移到 .builds 下并改用软链，无需重新构建
    if [ ! -L "$APP_DIR/.next" ]; then
      LEGACY="$STAGE_ROOT/legacy-$TS"
      mkdir -p "$LEGACY"
      mv "$APP_DIR/.next" "$LEGACY/.next"
      promote_link "$LEGACY/.next"
      readlink "$APP_DIR/.next" > "$STAGE_ROOT/.last-good" 2>/dev/null || true
      ok "已迁移到软链发布布局（原产物保留为回滚点 legacy-$TS）"
    fi
    ok "代码已是最新（$(git log --oneline -1)），服务健康，无需发布"
    exit 0
  fi
  warn "代码未变化但服务健康检查失败，按强制重建处理"
  FORCE=1
fi
[ "$BEFORE" = "$AFTER" ] && ok "代码未变化，按 --force 重新构建" || ok "代码更新：${BEFORE:0:7} → ${AFTER:0:7}"

# ---------------------------------------------------------------- 3. 依赖
if [ ! -d "$APP_DIR/node_modules" ] || echo "$CHANGED" | grep -qE '^(package\.json|package-lock\.json)$'; then
  step "安装依赖（受控内存）"
  if ! run_guarded "$APP_DIR/logs/install-$TS.log" "cd \"$APP_DIR\" && npm install --no-audit --no-fund --prefer-offline"; then
    warn "依赖安装失败，日志末尾："
    tail -15 "$APP_DIR/logs/install-$TS.log" | sed 's/^/     /'
    die "已中止，线上未改动"
  fi
  ok "依赖就绪"
else
  ok "依赖无变更，跳过 npm install"
fi

# ---------------------------------------------------------------- 4. 数据库
if echo "$CHANGED" | grep -qE '^prisma/'; then
  step "应用数据库迁移"
  if ! npx prisma migrate deploy 2>&1 | tail -5; then
    die "迁移失败，已中止（线上仍跑旧版本）"
  fi
  ok "迁移完成（构建时 prebuild 会重新生成客户端）"
else
  ok "Prisma 无变更，跳过迁移"
fi

# ---------------------------------------------------------------- 5. 隔离构建
STAGE="$STAGE_ROOT/$TS"
step "隔离构建（源码复制到 .builds/$TS）"
mkdir -p "$STAGE"
EXCLUDES=(/.git /node_modules /.next '/.next.*' /.builds /data /storage /logs /client /design /docs /tool /prototype /.screenshots /.workbuddy /.trae /server.log /.env '/*.tsbuildinfo')
RSYNC_ARGS=()
TAR_ARGS=()
for e in "${EXCLUDES[@]}"; do
  # rsync 的绝对模式锚定到传输根，避免误伤 src/app/(public)/docs 这类同名子目录
  RSYNC_ARGS+=(--exclude="$e")
  TAR_ARGS+=(--exclude=".$e")
done
if command -v rsync >/dev/null 2>&1; then
  rsync -a "${RSYNC_ARGS[@]}" "$APP_DIR"/ "$STAGE"/ || die "源码复制失败"
else
  tar -C "$APP_DIR" -cf - "${TAR_ARGS[@]}" . | tar -C "$STAGE" -xf - || die "源码复制失败"
fi
# 构建期需要共享运行时数据：node_modules、.env、data、storage
# node_modules 用硬链接复制进暂存目录：Turbopack 只解析工作区根内的模块，
# 软链到仓库外会被判定为找不到 next 包；硬链接不占额外磁盘、秒级完成。
cp -al "$APP_DIR/node_modules" "$STAGE/node_modules" || die "node_modules 硬链接复制失败"
ln -sfn "$APP_DIR/.env" "$STAGE/.env"
ln -sfn "$APP_DIR/data" "$STAGE/data"
ln -sfn "$APP_DIR/storage" "$STAGE/storage"
ok "源码已就位（不含 client/design/docs 等非 Web 资产）"

BUILD_LOG="$APP_DIR/logs/build-$TS.log"
if ! run_guarded "$BUILD_LOG" "cd \"$STAGE\" && export NODE_OPTIONS=\"--max-old-space-size=${BUILD_HEAP_MB}\"; npm run build"; then
  echo
  warn "构建失败，日志末尾："
  tail -20 "$BUILD_LOG" | sed 's/^/     /'
  # 标记为失败产物，避免后续 --rollback 误选
  [ -d "$STAGE/.next" ] && mv "$STAGE/.next" "$STAGE/.next.failed" 2>/dev/null
  die "构建失败，线上未改动（旧版本继续服务）。完整日志：$BUILD_LOG"
fi

MISSING=""
for f in BUILD_ID routes-manifest.json prerender-manifest.json required-server-files.json server static; do
  [ -e "$STAGE/.next/$f" ] || MISSING="$MISSING $f"
done
[ -z "$MISSING" ] || die "构建产物不完整，缺少：$MISSING（线上未改动）"
BUILD_ID=$(cat "$STAGE/.next/BUILD_ID" 2>/dev/null || echo unknown)
ok "构建完成，产物完整（BUILD_ID $BUILD_ID）"

# ---------------------------------------------------------------- 6. 原子切换
step "切换产物（软链原子替换）"
if [ -e "$APP_DIR/.next" ] && [ ! -L "$APP_DIR/.next" ]; then
  LEGACY="$STAGE_ROOT/legacy-$TS"
  mkdir -p "$LEGACY"
  mv "$APP_DIR/.next" "$LEGACY/.next"
  ok "旧 .next 已归档为回滚点 legacy-$TS"
fi
PREV_TARGET=$(readlink "$APP_DIR/.next" 2>/dev/null || true)
[ -n "$PREV_TARGET" ] && ok "上一个产物：$PREV_TARGET"
promote_link "$STAGE/.next"
ok ".next → $STAGE/.next"

# ---------------------------------------------------------------- 7. 重启自检
step "重启服务并健康检查"
systemctl restart "$SERVICE"
if wait_health 90; then
  ok "健康检查通过（$HEALTH_URL）"
  readlink "$APP_DIR/.next" > "$STAGE_ROOT/.last-good" 2>/dev/null || true
else
  warn "新版本健康检查失败，自动回滚"
  systemctl stop "$SERVICE" >/dev/null 2>&1 || true
  if rollback_to_target "$PREV_TARGET" || rollback_to_previous; then
    # 标记新产物为异常，后续回滚不会再选中它
    [ -d "$STAGE/.next" ] && mv "$STAGE/.next" "$STAGE/.next.bad" 2>/dev/null
    warn "已回滚到上一个可用产物，服务健康。新产物请检查：$BUILD_LOG"
    exit 2
  fi
  warn "回滚失败，日志末尾："
  if [ -f "$APP_DIR/logs/appstore.log" ]; then
    tail -20 "$APP_DIR/logs/appstore.log" | sed 's/^/     /'
  else
    journalctl -u "$SERVICE" -n 20 --no-pager 2>/dev/null | sed 's/^/     /'
  fi
  die "发布失败且无法回滚，需人工介入"
fi

# ---------------------------------------------------------------- 9. 清理
step "清理旧产物"
CURRENT_REAL=$(readlink -f "$APP_DIR/.next" 2>/dev/null || true)
KEPT=0
while read -r d; do
  [ -z "$d" ] && continue
  [ "$(readlink -f "$d/.next" 2>/dev/null)" = "$CURRENT_REAL" ] && continue
  KEPT=$((KEPT + 1))
  if [ "$KEPT" -ge "$KEEP_BUILDS" ]; then
    rm -rf "$d"
  fi
done < <(find "$STAGE_ROOT" -mindepth 1 -maxdepth 1 -type d -printf '%T@\t%p\n' 2>/dev/null | sort -rn | cut -f2-)
ls -1t "$APP_DIR"/logs/build-*.log 2>/dev/null | tail -n +6 | xargs -r rm -f
ok "保留最近 $KEEP_BUILDS 个可用产物与 5 份构建日志"

# 可选：清理本次构建目录中不再需要的源码副本，只保留 .next（失败不影响运行）
if [ -n "$CURRENT_REAL" ] && [ -d "$STAGE/.next" ]; then
  find "$STAGE" -mindepth 1 -maxdepth 1 ! -name '.next' -exec rm -rf {} + 2>/dev/null || true
fi

echo "═══════════════════════════════════════"
echo " ✅ 发布完成：$(git log --oneline -1)"
echo "    BUILD_ID $BUILD_ID · $HEALTH_URL · 回滚：bash $0 --rollback"
echo "═══════════════════════════════════════"
