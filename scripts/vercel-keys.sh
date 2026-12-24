#!/bin/sh
# Copies the keys in backend/.env to the live site. They are stored encrypted on Vercel, and only
# their names are printed here, never their values. Run it again after changing a key, then redeploy
# with: vercel deploy --prod
cd "$(dirname "$0")/.." || exit 1

if ! vercel whoami >/dev/null 2>&1; then
  echo "Vercel doesn't know you on this computer yet. Run this first: vercel login"
  exit 1
fi

# Ek key Vercel pe save karta hai. Value stdin se jaati hai, command mein nahi, taaki woh terminal
# history ya chal rahe programs ki list mein na dikhe.
send() {
  if printf %s "$2" | vercel env add "$1" --environment production --sensitive --force >/dev/null 2>&1; then
    echo "$1: sent"
  else
    echo "$1: FAILED"
  fi
}

names="GEMINI_API_KEY GROQ_API_KEY LLM_PROVIDER GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET
  GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET"

for name in $names; do
  # Quotes and spaces around a value are not part of the key.
  value=$(sed -n "s/^$name=//p" backend/.env | tail -1 | tr -d "\"'[:space:]")
  if [ -n "$value" ]; then
    send "$name" "$value"
  else
    echo "$name: empty in backend/.env, skipped"
  fi
done

# Ask Vercel what it has now, instead of trusting the lines above.
printf "\nOn the live site now:\n"
there=$(vercel env ls --environment production 2>/dev/null)
for name in $names; do
  if echo "$there" | grep -qw "$name"; then echo "  yes  $name"; else echo "  NO   $name"; fi
done
