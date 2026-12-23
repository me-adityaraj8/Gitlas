#!/bin/sh
# Copies the keys the live site needs from backend/.env to Vercel, where they are stored
# encrypted. It prints only names, never values. Run it again after changing a key, then
# redeploy with: vercel deploy --prod
cd "$(dirname "$0")/.." || exit 1

for name in GEMINI_API_KEY GROQ_API_KEY LLM_PROVIDER GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET; do
  value=$(sed -n "s/^$name=//p" backend/.env | tail -1 | tr -d "\"'\r")
  if [ -z "$value" ]; then
    echo "$name: empty in backend/.env, skipped"
  elif printf %s "$value" | vercel env add "$name" production --sensitive --force >/dev/null 2>&1; then
    echo "$name: copied"
  else
    echo "$name: FAILED (are you signed in? try: vercel whoami)"
  fi
done
