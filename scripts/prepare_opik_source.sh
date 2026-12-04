set -eu
cd "$(dirname "$0")/.."
mkdir -p vendor
if [ ! -d vendor/Opik ]; then
    git clone --filter=blob:none --sparse --depth 1 --branch 2.4.5 --single-branch \
        https://github.com/comet-ml/opik.git vendor/Opik
fi
git -C vendor/Opik sparse-checkout set deployment/docker-compose
test "$(git -C vendor/Opik rev-parse HEAD)" = 19f18d4494df0a80142466d25ff2e4388efa0ef7
