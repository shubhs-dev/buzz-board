#!/usr/bin/env bash
# Creates the AppSync Events API for the Buzz Board and writes ../site/config.js.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE_FILE="$SCRIPT_DIR/.state"
CONFIG_FILE="$SCRIPT_DIR/../site/config.js"

# Default key expiry: 30 days from now (epoch seconds).
DEFAULT_EXPIRES=$(( $(date -u +%s) + 30 * 86400 ))
NAMESPACE="quiz"

DEFAULT_REGION="eu-west-2"

# Profile and region: a flag wins, then the environment, then the default.
PROFILE="${AWS_PROFILE:-}"
PROFILE_FROM=$([[ -n $PROFILE ]] && echo "AWS_PROFILE" || echo "the CLI's default")
REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-$DEFAULT_REGION}}"
if [[ -n ${AWS_REGION:-} ]]; then REGION_FROM="AWS_REGION"
elif [[ -n ${AWS_DEFAULT_REGION:-} ]]; then REGION_FROM="AWS_DEFAULT_REGION"
else REGION_FROM="default"; fi
NAME="buzz-board"
EXPIRES="$DEFAULT_EXPIRES"
DRY_RUN=0

usage() {
  cat <<EOF
Usage: setup.sh [options]

Creates an AppSync Events API (API_KEY auth for connect, publish and subscribe),
a channel namespace "$NAMESPACE" and an API key, then writes ../site/config.js
and records the API id in aws/.state. Safe to re-run: an API id in .state that
still exists is reused. At the end it prints the values for the repository
variables that the GitHub Pages workflow reads.

Options:
  --profile NAME    AWS CLI profile (default: \$AWS_PROFILE, else the CLI's default)
  --region REGION   AWS region (default: \$AWS_REGION, else \$AWS_DEFAULT_REGION,
                    else $DEFAULT_REGION)
  --name NAME       API name (default: buzz-board)
  --expires WHEN    API key expiry: epoch seconds or UTC time such as
                    2027-01-31T23:59:00Z (default: 30 days from now).
                    AppSync rounds down to the hour and requires the key to live
                    between 1 and 365 days from creation.
  --dry-run         Print each AWS command without running it
  --help            Show this help
EOF
}

die() { echo "ERROR: $*" >&2; exit 1; }
info() { echo "==> $*"; }
warn() { echo "WARN: $*" >&2; }

# Print a command in copy-pasteable form (to stderr so captured output stays clean).
show() {
  local a out="+" sq="'"
  for a in "$@"; do
    if [[ $a =~ ^[A-Za-z0-9_@%+=:,./-]+$ ]]; then
      out+=" $a"
    else
      out+=" '${a//$sq/$sq\\$sq$sq}'"
    fi
  done
  echo "$out" >&2
}

# Run an AWS command whose output we do not need.
run() {
  show "$@"
  if [[ $DRY_RUN -eq 1 ]]; then return 0; fi
  "$@"
}

while [[ $# -gt 0 ]]; do
  case $1 in
    --profile) [[ $# -ge 2 ]] || die "--profile needs a value"; PROFILE=$2; PROFILE_FROM="--profile"; shift 2 ;;
    --region)  [[ $# -ge 2 ]] || die "--region needs a value";  REGION=$2;  REGION_FROM="--region";  shift 2 ;;
    --name)    [[ $# -ge 2 ]] || die "--name needs a value";    NAME=$2;    shift 2 ;;
    --expires) [[ $# -ge 2 ]] || die "--expires needs a value"; EXPIRES=$2; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --help|-h) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

[[ $REGION =~ ^[a-z]{2}(-[a-z]+)+-[0-9]$ ]] || die "region '$REGION' does not look like an AWS region (e.g. eu-west-2)"
[[ -z $PROFILE || $PROFILE =~ ^[A-Za-z0-9_.@+=,/\ -]+$ ]] || die "profile '$PROFILE' has unexpected characters"
[[ $NAME =~ ^[A-Za-z0-9_\ -]{1,50}$ ]] || die "--name must be 1-50 characters of letters, digits, space, - or _"
if [[ $DRY_RUN -eq 0 ]]; then
  command -v aws >/dev/null 2>&1 || die "aws CLI not found on PATH"
fi

export AWS_PAGER=""
AWS=(aws)
if [[ -n $PROFILE ]]; then AWS+=(--profile "$PROFILE"); fi
AWS+=(--region "$REGION")

# Accepts epoch seconds or "YYYY-MM-DD[THH:MM[:SS]][Z]" in UTC. Works with BSD (macOS) and GNU date.
to_epoch() {
  local v=$1
  if [[ $v =~ ^[0-9]{9,11}$ ]]; then echo "$v"; return 0; fi
  v=${v%Z}
  v=${v/ /T}
  if [[ $v =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then v="${v}T23:59:59"; fi
  if [[ $v =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$ ]]; then v="${v}:00"; fi
  [[ $v =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$ ]] || return 1
  date -u -j -f '%Y-%m-%dT%H:%M:%S' "$v" +%s 2>/dev/null || date -u -d "${v}Z" +%s 2>/dev/null
}

fmt_epoch() {
  date -u -r "$1" '+%Y-%m-%d %H:%M UTC' 2>/dev/null || date -u -d "@$1" '+%Y-%m-%d %H:%M UTC'
}

EXPIRES_EPOCH=$(to_epoch "$EXPIRES") || die "cannot parse --expires '$EXPIRES' (use epoch seconds or e.g. 2027-01-31T23:59:00Z)"
NOW=$(date -u +%s)
# AppSync rounds the expiry down to the hour, so work with the rounded value.
EXPIRES_EPOCH=$(( EXPIRES_EPOCH / 3600 * 3600 ))
LIFETIME=$(( EXPIRES_EPOCH - NOW ))
if (( LIFETIME > 365 * 86400 )); then
  die "key expiry is more than 365 days away; AppSync allows at most 365 days"
fi
if (( LIFETIME < 86400 + 600 )); then
  # AppSync requires at least 1 day from creation; bump to ~26h so rounding cannot reject it.
  NEW_EPOCH=$(( (NOW + 93600) / 3600 * 3600 ))
  warn "AppSync keys must live at least 24h. $(fmt_epoch "$EXPIRES_EPOCH") is too soon; using $(fmt_epoch "$NEW_EPOCH") instead."
  EXPIRES_EPOCH=$NEW_EPOCH
fi

write_state() {
  {
    echo "API_ID=$API_ID"
    echo "REGION=$REGION"
    echo "NAME=$NAME"
    if [[ -n $PROFILE ]]; then echo "PROFILE=$PROFILE"; fi
  } > "$STATE_FILE"
}

state_get() {
  [[ -f $STATE_FILE ]] || return 0
  sed -n "s/^$1=//p" "$STATE_FILE" | head -n1
}

# Reads "<api id> <domain> <domain>" tokens from `--query 'api.[apiId, dns.*]' --output text`.
# Sets API_ID, HTTP_DOMAIN, REALTIME_DOMAIN.
parse_api_output() {
  local tok
  API_ID=""; HTTP_DOMAIN=""; REALTIME_DOMAIN=""
  for tok in $(printf '%s' "$1" | tr -s '[:space:]' ' '); do
    case $tok in
      *appsync-realtime-api*) REALTIME_DOMAIN=$tok ;;
      *appsync-api*)          HTTP_DOMAIN=$tok ;;
      None|null)              ;;
      *)                      [[ -z $API_ID ]] && API_ID=$tok ;;
    esac
  done
  [[ $API_ID =~ ^[A-Za-z0-9]{10,40}$ ]] || die "could not read the API id from AWS output: $1"
  [[ -n $HTTP_DOMAIN && -n $REALTIME_DOMAIN ]] || die "could not find both domains in the API's dns map: $1"
}

QUERY_API='api.[apiId, dns.*]'

info "Buzz Board setup"
echo "    profile : ${PROFILE:-<default>} (from $PROFILE_FROM)"
echo "    region  : $REGION (from $REGION_FROM)"
echo "    API name: $NAME"
echo "    namespace: $NAMESPACE"
echo "    key expiry: $(fmt_epoch "$EXPIRES_EPOCH") (epoch $EXPIRES_EPOCH)"
echo "    writes  : $CONFIG_FILE and $STATE_FILE"
[[ $DRY_RUN -eq 1 ]] && echo "    DRY RUN: AWS commands are printed, not run; nothing is written."

info "Checking which AWS account this is"
if [[ $DRY_RUN -eq 1 ]]; then
  show "${AWS[@]}" sts get-caller-identity
else
  show "${AWS[@]}" sts get-caller-identity
  "${AWS[@]}" sts get-caller-identity --output text --query '[Account, Arn]' | sed 's/^/    account and caller: /'
fi

REUSE=0
EXISTING_ID=$(state_get API_ID)
API_ID=""; HTTP_DOMAIN=""; REALTIME_DOMAIN=""

if [[ -n $EXISTING_ID ]]; then
  [[ $EXISTING_ID =~ ^[A-Za-z0-9]{10,40}$ ]] || die "$STATE_FILE has a malformed API_ID"
  info "Found API id $EXISTING_ID in .state; checking it still exists"
  show "${AWS[@]}" appsync get-api --api-id "$EXISTING_ID" --query "$QUERY_API" --output text
  if [[ $DRY_RUN -eq 1 ]]; then
    echo "    (dry run: not checked; would reuse it if it exists, otherwise create a new one)"
    API_ID=$EXISTING_ID
    HTTP_DOMAIN="${EXISTING_ID}.appsync-api.${REGION}.amazonaws.com"
    REALTIME_DOMAIN="${EXISTING_ID}.appsync-realtime-api.${REGION}.amazonaws.com"
    REUSE=1
  else
    rc=0
    out=$("${AWS[@]}" appsync get-api --api-id "$EXISTING_ID" --query "$QUERY_API" --output text 2>&1) || rc=$?
    if [[ $rc -eq 0 ]]; then
      parse_api_output "$out"
      REUSE=1
      echo "    API exists; reusing it."
    elif [[ $out == *NotFoundException* ]]; then
      warn "API $EXISTING_ID no longer exists; a new one will be created."
    else
      die "could not check API $EXISTING_ID: $out"
    fi
  fi
else
  # No state: guard against creating a duplicate if .state was lost.
  info "No .state yet; checking no API called '$NAME' already exists"
  show "${AWS[@]}" appsync list-apis --query "apis[?name=='$NAME'].apiId" --output text
  if [[ $DRY_RUN -eq 0 ]]; then
    dupes=$("${AWS[@]}" appsync list-apis --query "apis[?name=='$NAME'].apiId" --output text)
    if [[ -n $dupes && $dupes != None ]]; then
      die "an API named '$NAME' already exists here (id: $dupes) but .state is missing. Delete it, choose another --name, or put API_ID=<id> in $STATE_FILE to reuse it."
    fi
  fi
fi

if [[ $REUSE -eq 0 ]]; then
  info "Creating Event API '$NAME' (API_KEY for connect, publish and subscribe)"
  EVENT_CONFIG='{"authProviders":[{"authType":"API_KEY"}],"connectionAuthModes":[{"authType":"API_KEY"}],"defaultPublishAuthModes":[{"authType":"API_KEY"}],"defaultSubscribeAuthModes":[{"authType":"API_KEY"}]}'
  show "${AWS[@]}" appsync create-api --name "$NAME" --event-config "$EVENT_CONFIG" --query "$QUERY_API" --output text
  if [[ $DRY_RUN -eq 1 ]]; then
    API_ID="<api-id>"
    HTTP_DOMAIN="<api-id>.appsync-api.${REGION}.amazonaws.com"
    REALTIME_DOMAIN="<api-id>.appsync-realtime-api.${REGION}.amazonaws.com"
  else
    out=$("${AWS[@]}" appsync create-api --name "$NAME" --event-config "$EVENT_CONFIG" --query "$QUERY_API" --output text)
    parse_api_output "$out"
    # Record the id straight away so teardown can find it even if a later step fails.
    write_state
    echo "    created API $API_ID (saved to $STATE_FILE)"
  fi
fi

info "Channel namespace '$NAMESPACE'"
NS_EXISTS=0
if [[ $REUSE -eq 1 && $DRY_RUN -eq 0 ]]; then
  show "${AWS[@]}" appsync get-channel-namespace --api-id "$API_ID" --name "$NAMESPACE"
  if "${AWS[@]}" appsync get-channel-namespace --api-id "$API_ID" --name "$NAMESPACE" >/dev/null 2>&1; then
    NS_EXISTS=1
    echo "    namespace already exists; leaving it."
  fi
fi
if [[ $NS_EXISTS -eq 0 ]]; then
  # No auth-mode overrides: the namespace inherits API_KEY from the API defaults.
  run "${AWS[@]}" appsync create-channel-namespace --api-id "$API_ID" --name "$NAMESPACE" >/dev/null
fi

info "API key (expires $(fmt_epoch "$EXPIRES_EPOCH"))"
API_KEY=""
if [[ $REUSE -eq 1 && $DRY_RUN -eq 0 ]]; then
  # Reuse a key that lasts at least as long as requested.
  show "${AWS[@]}" appsync list-api-keys --api-id "$API_ID" --query "apiKeys[?expires >= \`$EXPIRES_EPOCH\`].id | [0]" --output text
  API_KEY=$("${AWS[@]}" appsync list-api-keys --api-id "$API_ID" --query "apiKeys[?expires >= \`$EXPIRES_EPOCH\`].id | [0]" --output text 2>/dev/null || true)
  if [[ $API_KEY == None || $API_KEY == null ]]; then API_KEY=""; fi
  if [[ -n $API_KEY ]]; then echo "    reusing an existing key that is valid long enough."; fi
fi
if [[ -z $API_KEY ]]; then
  show "${AWS[@]}" appsync create-api-key --api-id "$API_ID" --description "buzz-board temporary key" --expires "$EXPIRES_EPOCH" --query apiKey.id --output text
  if [[ $DRY_RUN -eq 1 ]]; then
    API_KEY="<api-key>"
  else
    API_KEY=$("${AWS[@]}" appsync create-api-key --api-id "$API_ID" --description "buzz-board temporary key" --expires "$EXPIRES_EPOCH" --query apiKey.id --output text)
  fi
fi
if [[ $DRY_RUN -eq 0 ]]; then
  [[ $API_KEY =~ ^[A-Za-z0-9_-]{10,}$ ]] || die "unexpected API key value returned by AWS"
fi

CONFIG_BODY=$(cat <<EOF
window.QUIZ_CONFIG = {
  httpDomain: "$HTTP_DOMAIN",
  realtimeDomain: "$REALTIME_DOMAIN",
  apiKey: "$API_KEY",
  namespace: "$NAMESPACE"
};
EOF
)

# Values for the GitHub Pages workflow (.github/workflows/pages.yml), which writes config.js from them.
print_repo_vars() {
  info "Repository variables for GitHub Pages"
  echo "    Set these in the repository: Settings > Secrets and variables > Actions > Variables."
  echo "    The key is not a secret: anyone who opens the published page can read it."
  echo
  echo "    QUIZ_HTTP_DOMAIN=$HTTP_DOMAIN"
  echo "    QUIZ_REALTIME_DOMAIN=$REALTIME_DOMAIN"
  echo "    QUIZ_API_KEY=$API_KEY"
  echo
  echo "    Or with the GitHub CLI, from the repository folder:"
  echo "      gh variable set QUIZ_HTTP_DOMAIN --body '$HTTP_DOMAIN'"
  echo "      gh variable set QUIZ_REALTIME_DOMAIN --body '$REALTIME_DOMAIN'"
  echo "      gh variable set QUIZ_API_KEY --body '$API_KEY'"
  echo "    Then re-run the Pages workflow (Actions > Deploy to GitHub Pages > Run workflow)."
}

if [[ $DRY_RUN -eq 1 ]]; then
  info "Dry run: would write $CONFIG_FILE:"
  echo "$CONFIG_BODY"
  echo
  info "Dry run: would write $STATE_FILE with API_ID=$API_ID"
  print_repo_vars
  exit 0
fi

info "Writing $CONFIG_FILE"
mkdir -p "$(dirname "$CONFIG_FILE")"
tmp="$CONFIG_FILE.tmp.$$"
printf '%s\n' "$CONFIG_BODY" > "$tmp"
mv "$tmp" "$CONFIG_FILE"

write_state

info "Done"
echo "    API id          : $API_ID"
echo "    http domain     : $HTTP_DOMAIN"
echo "    realtime domain : $REALTIME_DOMAIN"
echo "    key expires     : $(fmt_epoch "$EXPIRES_EPOCH")"
print_repo_vars
echo
echo "    Next: open site/index.html#host to check that it connects."
echo "    When the game is over: aws/teardown.sh deletes this API and its key."
