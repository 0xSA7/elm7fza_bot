#!/usr/bin/env bash
# ═══ notify.sh: تقرير الحالة على تليجرام (خطوة واحدة بتيجي دائماً في الآخر) ═══
# المدخل : $1 = success|failure|cancelled  + BOT_TOKEN + MY_CHAT_ID (env)
# بيجيب بنفسه: اسم البوت (getMe) + رسالة الكوميت + رقم النسخة
# وبيتأكد إن تليجرام رد ok:true قبل ما يقول «اتبعت»
# من غير set -e عمداً: عايزين نحاول نبعت التقرير حتى لو جزء فشل
set -uo pipefail

STATUS="${1:-success}"
BOT_TOKEN="${BOT_TOKEN:-}"
MY_CHAT_ID="${MY_CHAT_ID:-}"
COMMIT_SHA="$(echo "${GITHUB_SHA:-}" | cut -c1-7)"
[ -n "$COMMIT_SHA" ] || COMMIT_SHA="local"
RUN_URL="${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"
FILES_COUNT="${FILES_COUNT:-?}"

test -n "$BOT_TOKEN" && test -n "$MY_CHAT_ID" || {
  echo "⚠️ BOT_TOKEN أو MY_CHAT_ID ناقص، التقرير مش هيتابع"; exit 0; }

# ── معلومات الكوميت والنسخة (كانوا خطوتين في الـ workflow، دلوقتي جوه) ──
COMMIT_MSG="$(git log -1 --pretty=%s 2>/dev/null | tr '\n' ' ')"
[ -n "$COMMIT_MSG" ] || COMMIT_MSG="N/A"
APP_VERSION="$(grep -oE 'VERSION:[[:space:]]*[0-9]+' src/Config.js 2>/dev/null | head -1 | grep -oE '[0-9]+' || true)"
[ -n "$APP_VERSION" ] || APP_VERSION="?"

# ── فحص البوت: getMe ──
BOT_NAME="?"
BOT_ALIVE=0
ME="$(curl -sS --retry 3 --retry-delay 2 --max-time 15 \
  "https://api.telegram.org/bot${BOT_TOKEN}/getMe" 2>/dev/null || true)"
if echo "$ME" | grep -q '"ok":true'; then
  BOT_ALIVE=1
  BOT_NAME="$(echo "$ME" | grep -o '"username":"[^"]*"' | head -1 | cut -d'"' -f4)"
fi

# ── بناء الرسالة ──
if [ "$STATUS" = "success" ]; then
  if [ "$BOT_ALIVE" = "1" ]; then
    TEXT=$(printf '✅ Deploy ناجح · Version %s\n\n📦 %s · %s\n☁️ Google Apps Script: %s ملف وصلوا ومطابقين 100%%\n🤖 البوت @%s: حي وشغال\n🔗 %s' \
      "$APP_VERSION" "$COMMIT_SHA" "$COMMIT_MSG" "$FILES_COUNT" "$BOT_NAME" "$RUN_URL")
  else
    TEXT=$(printf '🟡 الكود وصل جوجل بس البوت مش بيرد!\n\n📦 %s · %s · Version %s\n🤖 getMe فشل: راجع BOT_TOKEN أو الشبكة\n🔗 %s' \
      "$COMMIT_SHA" "$COMMIT_MSG" "$APP_VERSION" "$RUN_URL")
  fi
elif [ "$STATUS" = "cancelled" ]; then
  TEXT=$(printf '⚠️ Deploy اتلغى\n\n📦 %s · %s\n⚠️ الكود على جوجل ممكن يكون قديم، راجع السجل\n🔗 %s' \
    "$COMMIT_SHA" "$COMMIT_MSG" "$RUN_URL")
else
  TEXT=$(printf '🚨 Deploy فشل!\n\n📦 %s · %s\n⚠️ الكود على جوجل ممكن يكون قديم، راجع السجل\n🔗 %s' \
    "$COMMIT_SHA" "$COMMIT_MSG" "$RUN_URL")
fi

# ── الإرسال مع التأكد من ok:true (3 محاولات) ──
send() {
  local resp attempt
  for attempt in 1 2 3; do
    resp="$(curl -sS --max-time 15 -X POST "https://api.telegram.org/bot${BOT_TOKEN}/sendMessage" \
      --data-urlencode "chat_id=${MY_CHAT_ID}" \
      --data-urlencode "text=${1}" 2>/dev/null || true)"
    if echo "$resp" | grep -q '"ok":true'; then
      echo "✓ التقرير اتبعت على تليجرام (محاولة $attempt)"
      return 0
    fi
    echo "::warning::sendMessage ما ردش ok:true (محاولة $attempt): ${resp}"
    sleep 2
  done
  return 1
}

send "$TEXT" || {
  echo "::error::التقرير ما وصلش تليجرام بعد 3 محاولات"
  [ "$STATUS" = "success" ] || exit 0   # التشغيلة أصلاً حمرا، مفيش جديد نضيفه
  exit 1                                 # نجاح من غير تقرير = مش نجاح كامل
}

# نجاح الـ deploy مع بوت ميت = التشغيلة تحمر (نفس اللي خطوة getMe القديمة كانت بتعمله)
if [ "$STATUS" = "success" ] && [ "$BOT_ALIVE" != "1" ]; then
  echo "::error::البوت مش بيرد بعد الـ deploy"
  exit 1
fi
exit 0
