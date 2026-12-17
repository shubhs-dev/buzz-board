#!/usr/bin/env bash
# Deletes the AppSync Events API that aws/setup.sh recorded in aws/.state, and nothing else.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE_FILE="$SCRIPT_DIR/.state"
CONFIG_FILE="$SCRIPT_DIR/../site/config.js"
DEFAULT_REGION="eu-west-2"

PROFILE=""
PROFILE_FROM=""
REGION=""
REGION_FROM=""
DRY_RUN=0
YES=0

usage() {
  cat <<EOF
Usage: teardown.sh [options]

Deletes the AppSync Events API whose id setup.sh recorded in aws/.state. Its
channel namespace and API keys go with it. Nothing else in the account is
touched. Shows the account and the API, and asks before deleting. Once the
delete succeeds it removes aws/.state, and site/config.js if that file points
at this API, so the page goes back to local mode.

Options:
  --profile NAME    AWS CLI profile (default: the one in .state, else
                    \$AWS_PROFILE, else the CLI's default)
  --region REGION   AWS region (default: the one in .state, else \$AWS_REGION,
                    else \$AWS_DEFAULT_REGION, else $DEFAULT_REGION)
  --dry-run         Print each AWS command without running it; delete nothing
  --yes, -y         Delete without asking
  --help, -h        Show this help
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

while [[ $# -gt 0 ]]; do
  case $1 in
    --profile) [[ $# -ge 2 ]] || die "--profile needs a value"; PROFILE=$2; PROFILE_FROM="--profile"; shift 2 ;;
    --region)  [[ $# -ge 2 ]] || die "--region needs a value";  REGION=$2;  REGION_FROM="--region";  shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --yes|-y)  YES=1; shift ;;
    --help|-h) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

[[ -f $STATE_FILE ]] || die "$STATE_FILE not found, so there is no API recorded to delete. setup.sh writes it when it creates one."

state_get() {
  sed -n "s/^$1=//p" "$STATE_FILE" | head -n1
}

API_ID=$(state_get API_ID)
STATE_REGION=$(state_get REGION)
STATE_NAME=$(state_get NAME)
STATE_PROFILE=$(state_get PROFILE)
[[ $API_ID =~ ^[A-Za-z0-9]{10,40}$ ]] || die "$STATE_FILE has no valid API_ID"

# The API lives where setup.sh created it, so .state comes before the environment.
if [[ -n $REGION && -n $STATE_REGION && $REGION != "$STATE_REGION" ]]; then
  die "--region $REGION differs from the region in .state ($STATE_REGION), where the API was created"
fi
if [[ -z $REGION ]]; then
  if [[ -n $STATE_REGION ]]; then REGION=$STATE_REGION; REGION_FROM=".state"
  elif [[ -n ${AWS_REGION:-} ]]; then REGION=$AWS_REGION; REGION_FROM="AWS_REGION"
  elif [[ -n ${AWS_DEFAULT_REGION:-} ]]; then REGION=$AWS_DEFAULT_REGION; REGION_FROM="AWS_DEFAULT_REGION"
  else REGION=$DEFAULT_REGION; REGION_FROM="default"; fi
fi
if [[ -z $PROFILE_FROM ]]; then
  if [[ -n $STATE_PROFILE ]]; then PROFILE=$STATE_PROFILE; PROFILE_FROM=".state"
  elif [[ -n ${AWS_PROFILE:-} ]]; then PROFILE=$AWS_PROFILE; PROFILE_FROM="AWS_PROFILE"
  else PROFILE_FROM="the CLI's default"; fi
fi
[[ $REGION =~ ^[a-z]{2}(-[a-z]+)+-[0-9]$ ]] || die "region '$REGION' does not look like an AWS region (e.g. eu-west-2)"
[[ -z $PROFILE || $PROFILE =~ ^[A-Za-z0-9_.@+=,/\ -]+$ ]] || die "profile '$PROFILE' has unexpected characters"
if [[ $DRY_RUN -eq 0 ]]; then
  command -v aws >/dev/null 2>&1 || die "aws CLI not found on PATH"
fi

export AWS_PAGER=""
AWS=(aws)
if [[ -n $PROFILE ]]; then AWS+=(--profile "$PROFILE"); fi
AWS+=(--region "$REGION")

info "Buzz Board teardown"
echo "    profile : ${PROFILE:-<default>} (from $PROFILE_FROM)"
echo "    region  : $REGION (from $REGION_FROM)"
echo "    API id  : $API_ID (from $STATE_FILE)"
echo "    deletes : that API, with its channel namespace and API keys"
[[ $DRY_RUN -eq 1 ]] && echo "    DRY RUN: AWS commands are printed, not run; nothing is deleted or removed."

info "Checking which AWS account this is"
show "${AWS[@]}" sts get-caller-identity --query '[Account, Arn]' --output text
ACCOUNT="<account>"
if [[ $DRY_RUN -eq 0 ]]; then
  who=$("${AWS[@]}" sts get-caller-identity --query '[Account, Arn]' --output text) || die "could not reach AWS with this profile and region"
  read -r ACCOUNT ARN <<<"$who"
  echo "    account : $ACCOUNT"
  echo "    caller  : $ARN"
fi

info "Looking up the API"
show "${AWS[@]}" appsync get-api --api-id "$API_ID" --query api.name --output text
API_NAME=${STATE_NAME:-<name>}
if [[ $DRY_RUN -eq 0 ]]; then
  rc=0
  out=$("${AWS[@]}" appsync get-api --api-id "$API_ID" --query api.name --output text 2>&1) || rc=$?
  if [[ $rc -ne 0 ]]; then
    if [[ $out == *NotFoundException* ]]; then
      die "API $API_ID was not found in account $ACCOUNT, region $REGION. It may already be deleted, or .state belongs to another account or region. Nothing was deleted and .state is kept; if you are sure the API is gone, delete $STATE_FILE yourself."
    fi
    die "could not look up API $API_ID: $out"
  fi
  API_NAME=$out
  echo "    name    : $API_NAME"
  if [[ -n $STATE_NAME && $API_NAME != "$STATE_NAME" ]]; then
    warn "this API is named '$API_NAME', but .state recorded '$STATE_NAME'"
  fi
fi

if [[ $DRY_RUN -eq 1 ]]; then
  echo "    (dry run: would ask before deleting, unless --yes)"
elif [[ $YES -eq 1 ]]; then
  echo "    --yes given: deleting without asking."
else
  [[ -t 0 ]] || die "cannot ask for confirmation without a terminal; re-run with --yes to delete without asking"
  read -r -p "Delete API '$API_NAME' ($API_ID) in account $ACCOUNT, region $REGION? [y/N] " answer
  if [[ ! $answer =~ ^[Yy]([Ee][Ss])?$ ]]; then
    echo "Nothing deleted."
    exit 1
  fi
fi

info "Deleting API $API_ID"
show "${AWS[@]}" appsync delete-api --api-id "$API_ID"
if [[ $DRY_RUN -eq 1 ]]; then
  info "Dry run: would then remove $STATE_FILE"
  if [[ -f $CONFIG_FILE ]] && grep -qF "$API_ID" "$CONFIG_FILE"; then
    info "Dry run: would remove $CONFIG_FILE (it points at this API)"
  fi
  exit 0
fi
"${AWS[@]}" appsync delete-api --api-id "$API_ID" || die "delete failed; $STATE_FILE is kept so you can try again"
echo "    deleted."

rm -f "$STATE_FILE"
echo "    removed $STATE_FILE"
if [[ -f $CONFIG_FILE ]]; then
  if grep -qF "$API_ID" "$CONFIG_FILE"; then
    rm -f "$CONFIG_FILE"
    echo "    removed $CONFIG_FILE, so the page runs in local mode again"
  else
    echo "    left $CONFIG_FILE alone: it does not point at this API"
  fi
fi

info "Done"
echo "    If the game is published with GitHub Pages, delete the repository variables"
echo "    QUIZ_HTTP_DOMAIN, QUIZ_REALTIME_DOMAIN and QUIZ_API_KEY (or set them from a new"
echo "    setup.sh run) and re-run the Pages workflow. Without them it publishes in local mode."
