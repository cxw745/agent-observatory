set -eu
cd "$(dirname "$0")/.."
PROJECT_DIRECTORY="$PWD"
export TMPDIR="$PROJECT_DIRECTORY/.work/runtime"
mkdir -p "$TMPDIR"
exec sudo env TMPDIR="$TMPDIR" docker compose \
    --project-name cxw-agent-observatory-opik \
    --env-file "$PROJECT_DIRECTORY/deploy/opik.env" \
    -f "$PROJECT_DIRECTORY/vendor/Opik/deployment/docker-compose/docker-compose.yaml" \
    -f "$PROJECT_DIRECTORY/deploy/opik.override.yaml" \
    --profile opik "$@"
