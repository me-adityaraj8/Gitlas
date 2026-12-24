#!/bin/sh
# Gives the live site its keys. They are stored encrypted on Vercel, and only their names
# are printed here, never their values. Run it again after changing a key, then redeploy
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

# These are the same here and on the live site, so they come from backend/.env.
for name in GEMINI_API_KEY GROQ_API_KEY LLM_PROVIDER GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET; do
  value=$(sed -n "s/^$name=//p" backend/.env | tail -1 | tr -d "\"'\r")
  if [ -n "$value" ]; then
    send "$name" "$value"
  else
    echo "$name: empty in backend/.env, skipped"
  fi
done

# The live site has a GitHub app of its own, so these two are asked for.
printf "\nClient ID of the live site's GitHub app (press Enter to skip): "
read -r id
if [ -n "$id" ]; then
  # Typing is hidden before the question appears, so even a quick paste never shows on screen.
  trap 'stty echo 2>/dev/null' EXIT INT TERM
  stty -echo 2>/dev/null
  printf "Its client secret (stays hidden while you paste): "
  read -r secret
  stty echo 2>/dev/null
  echo
  send GITHUB_CLIENT_ID "$id"
  send GITHUB_CLIENT_SECRET "$secret"
fi

# Ask Vercel what it has now, instead of trusting the lines above.
printf "\nOn the live site now:\n"
there=$(vercel env ls --environment production 2>/dev/null)
for name in GEMINI_API_KEY GROQ_API_KEY LLM_PROVIDER GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET \
  GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET; do
  if echo "$there" | grep -qw "$name"; then echo "  yes  $name"; else echo "  NO   $name"; fi
done
