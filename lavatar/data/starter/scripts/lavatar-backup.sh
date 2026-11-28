#!/usr/bin/env bash
# 大脑备份 + 轮转: SQLite 快照 + 进化资产内容库快照, 各保留最近 N 份 (默认 10)。
#
# 用法:  ./lavatar-backup.sh [保留份数]
# 环境:  BRAIN_DB_PATH  数据库路径 (默认 lavatar.db)
#        LAVATAR_BACKUP_DIR  备份目录 (默认 backups)
#        LAVATAR_EVO_DIR  进化资产本地缓存目录 (默认 ~/.lavatar/evolution)
set -euo pipefail

KEEP="${1:-10}"
DEST="${LAVATAR_BACKUP_DIR:-backups}"
DB="${BRAIN_DB_PATH:-lavatar.db}"

mkdir -p "$DEST"
python3 -m lavatar backup --db "$DB" --dest "$DEST"

# 轮转: 按修改时间倒序保留前 KEEP 份; DB 快照与其配对的内容库快照成对清理
ls -1t "$DEST"/lavatar-*.db 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r f; do
  rm -f -- "$f"
  rm -rf -- "${f%.db}.blobs"
done

echo "备份完成 (保留最近 ${KEEP} 份) → $DEST"
