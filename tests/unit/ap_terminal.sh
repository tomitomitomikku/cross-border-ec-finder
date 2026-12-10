#!/usr/bin/env bash
# 単体テスト仕様書のうち、ターミナルでの操作が必要なAP項目を実行する。
# 使い方: 起動中のサーバーを Ctrl+C で止めてから
#   bash ~/cross-border-ec-finder/tests/unit/ap_terminal.sh
# 結果は tests/unit/ap_terminal_log.txt に保存される。
# 対象: AP-50(ハッシュ), AP-56, AP-71, AP-72, AP-84, AP-150, AP-151, AP-152, AP-154, AP-155
# 途中で PostgreSQL を一時停止・再開するため、sudo のパスワードを聞かれることがある。

cd "$(dirname "$0")/../../src" || exit 1
LOG="$(cd ../tests/unit && pwd)/ap_terminal_log.txt"
: > "$LOG"
log() { echo "$@" | tee -a "$LOG"; }
DBURL='postgres://itemjournal:itemjournal@localhost:5432/itemjournal'
BASE='http://localhost:3000'
SPID=''

start_server() {
  "$@" node index.js > /tmp/ij_server.log 2>&1 &
  SPID=$!
  for _ in $(seq 1 40); do
    curl -s -o /dev/null "$BASE/api/search?keyword=a" && return 0
    sleep 0.5
  done
  log "サーバーが起動しませんでした。/tmp/ij_server.log を確認してください"; cat /tmp/ij_server.log | tee -a "$LOG"
  return 1
}
stop_server() { [ -n "$SPID" ] && kill "$SPID" 2>/dev/null; wait "$SPID" 2>/dev/null; SPID=''; }
trap stop_server EXIT
login() { curl -s -X POST "$BASE/api/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" -w ' HTTP%{http_code}'; }
signup() { curl -s -o /dev/null -X POST "$BASE/api/signup" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"pass1234\"}"; }

if curl -s -o /dev/null "$BASE/api/search?keyword=a"; then
  echo "サーバーが起動しています。Ctrl+C で止めてから、もう一度実行してください。"; trap - EXIT; exit 1
fi

log "== 実行環境"
log "date: $(date '+%Y-%m-%d %H:%M:%S')"
log "node: $(node -v) / $(psql --version) / $(uname -sr)"

log ""; log "== AP-50 / AP-56 password_hash"
log "$(psql "$DBURL" -At -F ' | ' -c "SELECT email, substr(password_hash,1,7) AS prefix, (password_hash = 'pass1234') AS is_plain FROM users WHERE email IN ('a@example.com','b@example.com') ORDER BY email;")"
log "a と b のハッシュが異なる: $(psql "$DBURL" -At -c "SELECT (SELECT password_hash FROM users WHERE email='a@example.com') <> (SELECT password_hash FROM users WHERE email='b@example.com');")"

start_server || exit 1

log ""; log "== AP-151 CORS 許可オリジン"
log "$(curl -s -i -H 'Origin: http://localhost:5173' "$BASE/api/search?keyword=a" | grep -i -E '^HTTP|^access-control')"
log ""; log "== AP-152 CORS 許可外オリジン"
log "$(curl -s -i -H 'Origin: https://evil.example.com' "$BASE/api/search?keyword=a" | grep -i -E '^HTTP|^access-control')"
log "（Access-Control-Allow-Origin の行がなければ付いていない）"

log ""; log "== AP-154 Cookie の属性（NODE_ENV 未設定）"
log "$(curl -s -i -X POST "$BASE/api/login" -H 'Content-Type: application/json' -d '{"email":"a@example.com","password":"pass1234"}' | grep -i '^set-cookie' | sed -E 's/(connect\.sid=)[^;]+/\1(値は省略)/')"

log ""; log "== AP-84 期限切れトークン"
EXPIRED=$(node -e "require('dotenv').config({quiet:true});const jwt=require('jsonwebtoken');const s=process.env.JWT_SECRET||process.env.SESSION_SECRET||'kari-no-himitsu-kagi';console.log(jwt.sign({userId:1,iat:Math.floor(Date.now()/1000)-8*86400,exp:Math.floor(Date.now()/1000)-86400},s))" 2>/dev/null)
log "$(curl -s "$BASE/api/me" -H "Authorization: Bearer $EXPIRED" -w ' HTTP%{http_code}')"

log ""; log "== AP-72 サーバー再起動でロック解除"
signup restart@example.com
for _ in 1 2 3 4; do login restart@example.com wrong > /dev/null; done
log "再起動前（正しいパスワード）: $(login restart@example.com pass1234 | sed -E 's/"token":"[^"]+"/"token":"(省略)"/')"
stop_server; start_server || exit 1
log "再起動後（正しいパスワード）: $(login restart@example.com pass1234 | sed -E 's/"token":"[^"]+"/"token":"(省略)"/')"

log ""; log "== AP-71 DB停止中のログイン（PostgreSQL を一時停止します）"
sudo systemctl stop postgresql
log "$(login a@example.com pass1234)"
sudo systemctl start postgresql
sleep 2
log "DB再開後のログイン: $(login a@example.com pass1234 | sed -E 's/"token":"[^"]+"/"token":"(省略)"/')"
stop_server

log ""; log "== AP-155 秘密鍵を未設定にして起動"
if start_server env SESSION_SECRET= JWT_SECRET=; then
  TOKEN=$(curl -s -X POST "$BASE/api/login" -H 'Content-Type: application/json' -d '{"email":"a@example.com","password":"pass1234"}' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.parse(s).token||'')}catch{console.log('')}})")
  log "起動: できた / ログインでトークン取得: $([ -n "$TOKEN" ] && echo できた || echo できなかった)"
  log "固定文字列 'kari-no-himitsu-kagi' で検証: $(node -e "const jwt=require('jsonwebtoken');try{jwt.verify(process.argv[1],'kari-no-himitsu-kagi');console.log('成功（固定の代替文字列で署名されている）')}catch(e){console.log('失敗: '+e.message)}" "$TOKEN")"
  stop_server
else
  log "起動: できなかった"
fi

log ""; log "== AP-150 DB接続失敗での起動"
timeout 30 env DATABASE_URL='postgres://nobody:nobody@localhost:1/none' node index.js > /tmp/ij_150.log 2>&1
CODE=$?
log "終了コード: $CODE"
log "$(grep -m1 -E 'DB|Error' /tmp/ij_150.log)"

log ""; log "== 完了"
trap - EXIT
