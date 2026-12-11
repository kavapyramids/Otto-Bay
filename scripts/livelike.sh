#!/usr/bin/env bash
# The live-like test copy (Phase 29, docs/handoffs/phase-29.md, "Live-like copy"). Runs ON the dev server, never the PC.
# A second local Supabase stack (project id ottobay-livelike, its own ports and volumes) with the Edge Functions, made-up
# logins only, and the built app behind one nginx on port 3200 that also passes the API paths to that stack's gateway.
# No live data, no live secret, no live project.
#
#   livelike.sh refresh <branch>   follow a branch: its code, new migrations (data kept), functions and a fresh build.
#                                  A failed migration stops it with the error and the data untouched (no reset); a copy
#                                  with no staff yet is loaded with made-up data. Ends by checking the copy has staff.
#   livelike.sh reset              fresh made-up data, new first-time passwords and a new test admin PIN
#   livelike.sh clear-lockouts     forget the copy's wrong sign-in tries
#   livelike.sh status             what is up
#   livelike.sh remove --yes       stop the stack and delete its data, the clone, the build and the web container
#
# The branch comes from the checks repo on the dev server (push it there first). First run:
#   git clone -b <branch> ~/code/ottobay-checks/repo.git ~/code/ottobay-livelike/app
#   bash ~/code/ottobay-livelike/app/scripts/livelike.sh refresh <branch>
# After that: bash ~/code/ottobay-livelike/app/scripts/livelike.sh <command>
#
# Secrets file (owner-only, outside every repo): ~/.config/ottobay-livelike/functions.env with exactly two lines,
# PIN_PEPPER=<made up on the server, 32+ characters> and TURNSTILE_SECRET_KEY=<Cloudflare's always-pass test secret>.
# Anything else in it is refused. The first-time passwords, and the test admin's PIN, go to
# ~/.config/ottobay-livelike/logins.txt (owner-only).
# Neither file is ever printed. Everything runs in main(), called on the last line, because refresh rewrites this file.
set -euo pipefail

# Nothing inherited may steer the CLI, Docker, Node or the build: the CLI honours SUPABASE_<SECTION>_<KEY> overrides
# (SUPABASE_PROJECT_ID would point a database reset at another stack), and Vite reads VITE_ values.
for v in $(compgen -e); do
  case "$v" in SUPABASE_* | VITE_* | NODE_OPTIONS | DOCKER_HOST | DOCKER_CONTEXT | PIN_PEPPER | TURNSTILE_* | OTTOBAY_* | HTTP_PROXY | HTTPS_PROXY | ALL_PROXY | NO_PROXY | http_proxy | https_proxy | all_proxy | no_proxy | NODE_USE_ENV_PROXY) unset "$v" ;; esac
done
unset v

ROOT="$HOME/code/ottobay-livelike"
APP="$ROOT/app"
SITE="$ROOT/site"
SOURCE="$HOME/code/ottobay-checks/repo.git"
CONF="$HOME/.config/ottobay-livelike"
SECRETS="$CONF/functions.env"
LOGINS="$CONF/logins.txt"
LIST="$CONF/list.txt"
PROJECT=ottobay-livelike
API=http://127.0.0.1:55321
DB="supabase_db_$PROJECT"
EDGE="supabase_edge_runtime_$PROJECT"
WEB=ottobay-livelike-web
PORT=3200
LIVE_REF=cfrrgqjdmtpgoapztesl
EXCLUDE=studio,imgproxy,mailpit,logflare,vector,postgres-meta,supavisor
# Cloudflare's published always-pass test site key: public by design (it ships in every page), never a live key.
SITE_KEY=1x00000000000000000000AA
# One made-up login per role (general manager, branch manager, sales, groomer), as create-logins.mjs makes them.
ROLE_LOGINS=(rj tracy rosie charlie)
EMAIL_DOMAIN=livelike.test # reserved for testing: nothing is ever delivered there
# One made-up admin, PIN only (Karlos's call, 10 Dec 2026; he may change it). It exists only on this copy.
TEST_ADMIN=testadmin
SUPABASE="$HOME/.local/bin/supabase"

die() {
  echo "livelike: $*" >&2
  exit 1
}

# The Supabase CLI, always on this copy's folder (whose project id is checked in patch_config).
sb() { "$SUPABASE" --workdir "$APP" "$@"; }

node_env() {
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh" >/dev/null
}

running() { [ "$(docker inspect -f '{{.State.Running}}' "$DB" 2>/dev/null)" = true ]; }

# Before anything destructive: the database container that will be hit is this copy's, by the CLI's own label.
assert_ours() {
  [ "$(docker inspect -f '{{index .Config.Labels "com.supabase.cli.project"}}' "$DB" 2>/dev/null)" = "$PROJECT" ] ||
    die "$DB is not labelled as project $PROJECT; refusing"
}

# Owner-only, exactly the two names, a long pepper, and the always-pass Turnstile test secret (never a real one).
load_secrets() {
  [ -f "$SECRETS" ] && [ ! -L "$SECRETS" ] || die "no secrets file at $SECRETS (see the top of this script)"
  [ "$(stat -c %a "$SECRETS")" = 600 ] || die "the secrets file must be owner-only: chmod 600 $SECRETS"
  local line
  PIN_PEPPER='' TURNSTILE_SECRET_KEY=''
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      PIN_PEPPER=*) PIN_PEPPER=${line#*=} ;;
      TURNSTILE_SECRET_KEY=*) TURNSTILE_SECRET_KEY=${line#*=} ;;
      *) die "the secrets file may hold only PIN_PEPPER and TURNSTILE_SECRET_KEY lines" ;;
    esac
  done <"$SECRETS"
  [ "${#PIN_PEPPER}" -ge 32 ] || die "PIN_PEPPER must be at least 32 characters"
  [[ "$TURNSTILE_SECRET_KEY" =~ ^1x0{31}AA$ ]] || die "TURNSTILE_SECRET_KEY must be Cloudflare's always-pass test secret"
}

# The CLI with the two function secrets in its environment, and only it (never npm, the build or the other scripts).
sb_secrets() { PIN_PEPPER="$PIN_PEPPER" TURNSTILE_SECRET_KEY="$TURNSTILE_SECRET_KEY" sb "$@"; }

# Never a clone linked to a hosted project, and never any .env file (Vite, the CLI and the function runtime read them).
guard_clone() {
  [ ! -e "$APP/supabase/.temp/project-ref" ] || die "this clone is linked to a hosted Supabase project; refusing"
  local f
  for f in "$APP"/.env "$APP"/.env.* "$APP"/supabase/.env "$APP"/supabase/.env.* "$APP"/supabase/functions/.env "$APP"/supabase/functions/.env.*; do
    if [ -e "$f" ] && [ "$f" != "$APP/.env.example" ]; then die "found $(basename "$f") in the clone; refusing"; fi
  done
}

# This copy's own project id, ports and function secrets, patched into the clone after each checkout (never committed).
patch_config() {
  local c="$APP/supabase/config.toml"
  sed -i "s/^project_id = .*/project_id = \"$PROJECT\"/" "$c"
  cat >>"$c" <<'TOML'

# Live-like copy: patched in by scripts/livelike.sh on the dev server, never committed.
[api]
port = 55321
[db]
port = 55322
shadow_port = 55320
[edge_runtime]
inspector_port = 55083
[edge_runtime.secrets]
PIN_PEPPER = "env(PIN_PEPPER)"
TURNSTILE_SECRET_KEY = "env(TURNSTILE_SECRET_KEY)"
TOML
  [ "$(grep -c '^project_id = ' "$c")" = 1 ] && grep -qx "project_id = \"$PROJECT\"" "$c" || die "config.toml's project id is not $PROJECT"
}

# The stack's keys from its own status. Refuses anything but this copy's gateway on loopback.
stack_env() {
  [ -f "$APP/supabase/config.toml" ] && grep -qx "project_id = \"$PROJECT\"" "$APP/supabase/config.toml" || die "no live-like clone yet: run refresh <branch>"
  running || die "the copy's stack is not running: run refresh <branch>"
  local line key value
  API_URL='' PUBLISHABLE='' SERVICE=''
  while IFS= read -r line; do
    key=${line%%=*} value=${line#*=}
    value=${value#\"} value=${value%\"}
    case "$key" in
      API_URL) API_URL=$value ;;
      PUBLISHABLE_KEY) PUBLISHABLE=$value ;;
      SERVICE_ROLE_KEY) SERVICE=$value ;;
    esac
  done < <(sb status -o env 2>/dev/null)
  [ "$API_URL" = "$API" ] || die "the stack's address is not $API; refusing"
  [ -n "$PUBLISHABLE" ] && [ -n "$SERVICE" ] || die "could not read the stack's keys"
}

# The functions read the secrets only at the stack's first start; Docker brings every container back after a reboot.
start_stack() {
  load_secrets
  # Its output lists the stack's keys: never printed (nor logged).
  if ! running; then sb_secrets start -x "$EXCLUDE" >/dev/null && echo "Stack started."; fi
  assert_ours
  keep_up
}

# Every container of this copy comes back after a reboot (the stack may recreate some on a reset, so this runs again).
keep_up() {
  local c
  for c in $(docker ps -aq --filter "label=com.supabase.cli.project=$PROJECT"); do
    docker update --restart unless-stopped "$c" >/dev/null
  done
}

psql_db() { docker exec "$DB" psql -v ON_ERROR_STOP=1 -qAt -U postgres -c "$1"; }

# How many staff rows the copy has (0 before the tables exist). Fails, rather than saying 0, if the database can't be
# read, so a hiccup is never taken for an empty copy and reset.
staff_count() {
  local has
  has=$(psql_db "select to_regclass('public.staff') is not null") || return 1
  if [ "$has" = t ]; then psql_db "select count(*) from public.staff"; else echo 0; fi
}

# Ends refresh and status: a copy with no staff can't be signed in to, so say so plainly (and fail).
check_staff() {
  local n
  n=$(staff_count) || { echo "staff: could not be read" >&2; return 1; }
  if ! [[ "$n" =~ ^[1-9][0-9]*$ ]]; then
    echo "staff: count could not be read, or it is zero (got '$n'). Nobody can sign in to this copy. Run reset to load made-up data." >&2
    return 1
  fi
  echo "staff: $n"
}

# Brings the database up to the branch. A seeded copy (it has staff) gets only the new migrations and keeps its data; an
# empty one (a first refresh, or a reset that died part way) is loaded with made-up data. A failed migration stops
# here: it never falls back to a reset, which would hide the real error and change the passwords testers are using.
update_db() {
  local n
  n=$(staff_count) || die "could not read the copy's staff count (is its database up?); nothing was changed"
  if [ "$n" = 0 ]; then
    echo "The copy has no staff yet: loading made-up data."
    reset_data
  elif ! sb_secrets migration up; then
    die "a migration failed (its error is above). The copy's data was left alone: nothing was reset, but the app code is now at the new branch. Fix the migration and refresh again, or run reset to start clean (new data and new first-time passwords)."
  fi
}

# A first-time password for one login per role. The old ones die with the data, so the file starts empty.
issue_passwords() {
  local login digest
  (
    umask 077
    : >"$LOGINS"
    for login in "${ROLE_LOGINS[@]}"; do printf '%s,%s@%s\n' "$login" "$login" "$EMAIL_DOMAIN"; done >"$LIST"
  )
  chmod 600 "$LOGINS" "$LIST"
  digest=$(pepper_digest)
  (cd "$APP" && VITE_SUPABASE_URL="$API" SUPABASE_SERVICE_ROLE_KEY="$SERVICE" PIN_PEPPER="$PIN_PEPPER" \
    node scripts/issue-passwords.mjs --project local --pepper-sha256 "$digest" --list "$LIST" --out "$LOGINS")
}

pepper_digest() { printf %s "$PIN_PEPPER" | sha256sum | cut -d' ' -f1; }

# The test admin, made by create-admin.mjs's test-copy mode (which itself refuses anything but this copy's loopback
# gateway). The script appends its random PIN to the logins file: never an argument, never printed.
make_test_admin() {
  assert_ours
  local digest
  digest=$(pepper_digest)
  (cd "$APP" && OTTOBAY_LIVELIKE_TEST_ADMIN=make-the-test-copy-admin VITE_SUPABASE_URL="$API" \
    SUPABASE_SERVICE_ROLE_KEY="$SERVICE" PIN_PEPPER="$PIN_PEPPER" node scripts/create-admin.mjs --project local \
    --login "$TEST_ADMIN" --pepper-sha256 "$digest" --new --test-copy --out "$LOGINS")
  chmod 600 "$LOGINS"
}

reset_data() {
  guard_clone
  load_secrets
  stack_env
  assert_ours
  sb_secrets db reset --no-seed
  keep_up # first: the restart policy must survive a failed password or admin step below (set -e)
  node_env
  (cd "$APP" && VITE_SUPABASE_URL="$API" SUPABASE_SERVICE_ROLE_KEY="$SERVICE" node scripts/create-logins.mjs --project local)
  psql_db "select private.seed_cars() where not exists (select 1 from public.cars);
           select private.seed_tasks() where not exists (select 1 from public.tasks);"
  issue_passwords
  make_test_admin
  echo "Reset done. First-time passwords and the test admin's PIN: $LOGINS (owner-only; never printed)."
}

clear_lockouts() {
  running || die "the copy's stack is not running"
  psql_db "delete from private.pin_tries; delete from private.pin_reset_requests;
           update private.staff_passwords set wrong_tries = 0, taken_tries = 0 where temporary;"
  echo "Lockouts cleared (wrong tries forgotten). A first-time password already removed by wrong tries needs reset."
}

# The app's packages (the seeding scripts need them too), installed again only when the lock file changes.
deps() {
  node_env
  local lock
  lock=$(sha256sum "$APP/package-lock.json" | cut -d' ' -f1)
  if [ ! -d "$APP/node_modules" ] || [ "$(cat "$ROOT/.lockhash" 2>/dev/null)" != "$lock" ]; then
    (cd "$APP" && npm ci --no-audit --no-fund --loglevel=error)
    echo "$lock" >"$ROOT/.lockhash"
  fi
}

build() {
  node_env
  cd "$APP"
  rm -rf dist
  env -u VITE_VAPID_PUBLIC_KEY -u VITE_DEMO_ADMIN VITE_DATA_SOURCE=supabase VITE_SUPABASE_URL=same-origin \
    VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE" VITE_TURNSTILE_SITE_KEY="$SITE_KEY" npm run build --silent
  build_guard dist
}

# Never a hosted Supabase project address, the live project or a loopback API address in what is served. A bare
# supabase.co is not enough: supabase-js itself lists `*.supabase.co`, so the guard looks for a real host before it.
# grep says 1 only when it read everything and found nothing: a match (0) or a read error (2) both abort.
build_guard() {
  local found=0
  grep -rliE "[a-z0-9][a-z0-9-]*\.supabase\.(co|in)|$LIVE_REF|127\.0\.0\.1:5" "$1" || found=$?
  [ "$found" = 1 ] || die "ABORT: a Supabase or loopback address is in the build (or it could not be read)"
}

serve() {
  mkdir -p "$SITE"
  find "$SITE" -mindepth 1 -delete
  cp -a "$APP/dist/." "$SITE/"
  cat >"$ROOT/nginx.conf" <<CONF
map \$http_upgrade \$connection_upgrade { default upgrade; '' close; }
server {
  listen $PORT;
  root /usr/share/nginx/html;
  location / { add_header Cache-Control "no-cache"; try_files \$uri /index.html; }
  location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; try_files \$uri =404; }
  # The API under the page's own address, only ever to this copy's gateway on loopback. A client's CF-Connecting-IP is
  # dropped, so through this port every tester is in the shared unknown-address sign-in bucket, as designed. This holds
  # only here: the gateway (55321) and database (55322) ports are reachable on the home and remote-access networks too,
  # where a caller can send their own header and pick a bucket, and the database takes the stack's default local
  # password. Accepted for made-up data (no firewall rule).
  location ~ ^/(auth|rest|functions|storage|realtime)/v1/ {
    proxy_pass $API;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection \$connection_upgrade;
    proxy_set_header CF-Connecting-IP "";
    proxy_read_timeout 1h;
    client_max_body_size 10m;
  }
}
CONF
  docker rm -f "$WEB" >/dev/null 2>&1 || true
  docker run -d --name "$WEB" --restart unless-stopped --network host \
    -v "$SITE:/usr/share/nginx/html:ro" -v "$ROOT/nginx.conf:/etc/nginx/conf.d/default.conf:ro" nginx:alpine >/dev/null
}

refresh() {
  local br=${1:-}
  [[ "$br" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] && git check-ref-format --branch "$br" >/dev/null 2>&1 ||
    die "usage: refresh <branch> (a plain branch name)"
  mkdir -p "$ROOT"
  [ -d "$APP/.git" ] || git clone -q "$SOURCE" "$APP"
  git -C "$APP" fetch -q origin
  git -C "$APP" rev-parse -q --verify "origin/$br^{commit}" >/dev/null || die "no branch $br in the checks repo (push it there first)"
  git -C "$APP" reset -q --hard "origin/$br"
  git -C "$APP" clean -qfdx -e node_modules
  # Carry on with the branch's own copy of this script, so a change to it takes effect in this same refresh.
  if [ -z "${LIVELIKE_CHECKED_OUT:-}" ] && [ -f "$APP/scripts/livelike.sh" ]; then
    LIVELIKE_CHECKED_OUT=1 exec bash "$APP/scripts/livelike.sh" refresh "$br"
  fi
  patch_config
  guard_clone
  start_stack
  stack_env
  deps
  echo "$br" >"$ROOT/branch" # the clone is already on this branch, so record it before the database update can fail
  update_db
  docker restart "$EDGE" >/dev/null # serves this branch's function code
  build
  serve
  echo "Live-like copy: branch $br at $(git -C "$APP" rev-parse --short HEAD), port $PORT."
  check_staff || exit 1
}

status() {
  echo "branch: $(cat "$ROOT/branch" 2>/dev/null || echo none) at $(git -C "$APP" rev-parse --short HEAD 2>/dev/null || echo none)"
  docker ps -a --filter "label=com.supabase.cli.project=$PROJECT" --format '{{.Names}}\t{{.Status}}' | sort
  docker ps -a --filter "name=^$WEB$" --format '{{.Names}}\t{{.Status}}'
  local web="http://127.0.0.1:$PORT"
  echo "app: $(curl -s -o /dev/null -w '%{http_code}' "$web/")"
  echo "auth (through the web port): $(curl -s -o /dev/null -w '%{http_code}' "$web/auth/v1/health")"
  echo "functions (through the web port): $(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS "$web/functions/v1/pin-sign-in")"
  if running; then check_staff || exit 1; else echo "staff: unknown (the stack is not running)"; fi
}

remove() {
  [ "${1:-}" = --yes ] || die "remove deletes the copy's data, clone, build and web container: run remove --yes"
  docker rm -f "$WEB" >/dev/null 2>&1 || true
  if docker inspect "$DB" >/dev/null 2>&1; then assert_ours; fi
  "$SUPABASE" stop --project-id "$PROJECT" --no-backup || true
  rm -rf "$ROOT"
  rm -f "$LOGINS" "$LIST"
  echo "Removed. The secrets file ($SECRETS) is kept; delete it too if the copy is gone for good."
}

main() {
  case "${1:-}" in
    refresh) refresh "${2:-}" ;;
    reset) reset_data ;;
    clear-lockouts) clear_lockouts ;;
    status) status ;;
    remove) remove "${2:-}" ;;
    *) die "usage: livelike.sh refresh <branch> | reset | clear-lockouts | status | remove --yes" ;;
  esac
}

main "$@"
