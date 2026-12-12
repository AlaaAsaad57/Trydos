#!/usr/bin/env bash
# Deploys one storefront image on the staging server.
#
# Who runs it: the "Deploy storefront" GitHub workflow
# (.github/workflows/deploy-storefront.yml), over SSH, after every push to
# `development`. The workflow builds the image; this script only pulls it.
#
# The deploy key in ~/.ssh/authorized_keys can run ONLY this script:
#   restrict,command="/home/frontenddev/bin/deploy-storefront" ssh-ed25519 ...
# So the workflow cannot run any other command with that key. The words after
# the host in the workflow's `ssh` call arrive in SSH_ORIGINAL_COMMAND:
#   <40-character commit SHA> <GitHub user who pushed>
# The registry token arrives on stdin. It is never written to disk for longer
# than the pull: the script logs out of the registry at the end.
#
# The server runs a COPY of this file, not the file in the checkout. A deploy
# changes the checkout, and bash must not read a script that changes under it.
# After you change this file, copy it again on the server:
#   install -m 755 ~/apps/Trydos/deploy/server-deploy-storefront.sh ~/bin/deploy-storefront
#
# Steps:
#   1. Check the input, take the lock, check the free disk.
#   2. Move the server checkout forward to that commit (docker-compose.yml).
#   3. Pull ghcr.io/alaaasaad57/trydos-storefront:<sha>.
#   4. Keep the running image as trydos-storefront:previous.
#   5. Tag the new image as trydos-storefront:latest and recreate the container.
#   6. Wait for /health and /sy-en. If they fail, start the previous image again.
#   7. Delete older registry images of the storefront (not :previous).
#
# Rollback by hand:
#   docker tag trydos-storefront:previous trydos-storefront:latest
#   docker compose up -d --no-build --force-recreate storefront

set -euo pipefail

REPO_DIR="$HOME/apps/Trydos"
IMAGE_REPO="ghcr.io/alaaasaad57/trydos-storefront"
LOCAL_IMAGE="trydos-storefront"
APP_URL="http://127.0.0.1:3000"
# One image is about 2.5 GB. The pull needs room for it plus its unpacked layers.
MIN_FREE_GB=6
HEALTH_WAIT_SECONDS=180

log() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }
fail() { log "DEPLOY_FAILED: $*"; exit 1; }

# ---------- 1. input, lock, disk ----------
read -r SHA ACTOR _ <<<"${SSH_ORIGINAL_COMMAND:-${*:-}}" || true
[[ "${SHA:-}" =~ ^[0-9a-f]{40}$ ]] || fail "expected a 40-character commit SHA, got '${SHA:-}'"
[[ "${ACTOR:-}" =~ ^[A-Za-z0-9-]{1,39}$ ]] || ACTOR="github-actions"

# Read the token before anything else, so stdin is free afterwards. A run by
# hand in a terminal has no token: the pull then works only for a public image.
TOKEN=""
[[ -t 0 ]] || TOKEN="$(cat || true)"

# One deploy at a time. A second one waits up to 15 minutes.
exec 9>"$HOME/.deploy-storefront.lock"
flock -w 900 9 || fail "another deploy still runs after 15 minutes"

log "deploy ${SHA} (pushed by ${ACTOR})"

free_gb="$(df -BG --output=avail / | tail -1 | tr -dc '0-9')"
log "free disk: ${free_gb} GB"
if (( free_gb < MIN_FREE_GB )); then
  fail "only ${free_gb} GB free, need ${MIN_FREE_GB} GB. Free space by hand first (for example: docker builder prune -af)"
fi

# ---------- 2. checkout ----------
cd "$REPO_DIR"
[[ "$(git branch --show-current)" == "development" ]] \
  || fail "the server checkout is not on development"
[[ -z "$(git status --porcelain --untracked-files=no)" ]] \
  || fail "the server checkout has local changes to tracked files"
git fetch -q origin development
# A re-run of an older deploy (a rollback) gives an older SHA. Then the merge
# says "Already up to date" and the checkout stays where it is.
git merge -q --ff-only "$SHA" || fail "cannot fast-forward the checkout to ${SHA}"
log "checkout at $(git rev-parse --short HEAD)"

# ---------- 3. pull ----------
if [[ -n "$TOKEN" ]]; then
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
  printf '%s' "$TOKEN" | docker login ghcr.io -u "$ACTOR" --password-stdin >/dev/null \
    || fail "registry login failed"
fi
log "pulling ${IMAGE_REPO}:${SHA}"
docker pull -q "${IMAGE_REPO}:${SHA}" >/dev/null || fail "pull failed for ${IMAGE_REPO}:${SHA}"
docker logout ghcr.io >/dev/null 2>&1 || true

# ---------- 4 + 5. swap ----------
if docker image inspect "${LOCAL_IMAGE}:latest" >/dev/null 2>&1; then
  docker tag "${LOCAL_IMAGE}:latest" "${LOCAL_IMAGE}:previous"
  log "kept the running image as ${LOCAL_IMAGE}:previous"
fi
docker tag "${IMAGE_REPO}:${SHA}" "${LOCAL_IMAGE}:latest"
docker compose up -d --no-build --force-recreate storefront

# ---------- 6. health ----------
healthy() {
  local h p
  h="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "${APP_URL}/health" || true)"
  p="$(curl -s -o /dev/null -m 30 -w '%{http_code}' "${APP_URL}/sy-en" || true)"
  log "health ${h}, /sy-en ${p}"
  [[ "$h" == "200" && "$p" == "200" ]]
}

deadline=$(( SECONDS + HEALTH_WAIT_SECONDS ))
sleep 10
until healthy; do
  if (( SECONDS >= deadline )); then
    log "the new image did not answer 200 within ${HEALTH_WAIT_SECONDS} s"
    if docker image inspect "${LOCAL_IMAGE}:previous" >/dev/null 2>&1; then
      docker tag "${LOCAL_IMAGE}:previous" "${LOCAL_IMAGE}:latest"
      docker compose up -d --no-build --force-recreate storefront
      fail "rolled back to the previous image. Read the app logs on the server: docker compose logs --tail=200 storefront"
    fi
    fail "no previous image to roll back to"
  fi
  sleep 5
done

# ---------- 7. clean up ----------
# Untag every other registry image of the storefront. An image that is also
# tagged :previous only loses the registry tag, so the rollback copy stays.
docker images "${IMAGE_REPO}" --format '{{.Repository}}:{{.Tag}}' | while read -r ref; do
  [[ "$ref" == "${IMAGE_REPO}:${SHA}" ]] && continue
  docker rmi "$ref" >/dev/null 2>&1 || true
done
docker image prune -f --filter "label=org.opencontainers.image.title=trydos-storefront" >/dev/null 2>&1 || true

log "free disk after: $(df -BG --output=avail / | tail -1 | tr -dc '0-9') GB"
log "DEPLOY_OK ${SHA}"
