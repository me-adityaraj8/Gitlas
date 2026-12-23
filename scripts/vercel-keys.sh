#!/bin/sh
# Gives the live site its keys. They are stored encrypted on Vercel, and only their names
# are printed here, never their values. Run it again after changing a key, then redeploy
# with: vercel deploy --prod
cd "$(dirname "$0")/.." || exit 1

# Ek key Vercel pe save karta hai. Value stdin se jaati hai, command mein nahi, taaki woh terminal
# history ya chal rahe programs ki list mein na dikhe.
send() {
  if printf %s "$2" | vercel env add "$1" production --sensitive --force >/dev/null 2>&1; then
    echo "$1: saved"
  else
    echo "$1: FAILED (are you signed in? try: vercel whoami)"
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
  printf "Its client secret (stays hidden while you paste): "
  trap 'stty echo 2>/dev/null' EXIT INT TERM
  stty -echo 2>/dev/null
  read -r secret
  stty echo 2>/dev/null
  echo
  send GITHUB_CLIENT_ID "$id"
  send GITHUB_CLIENT_SECRET "$secret"
fi
