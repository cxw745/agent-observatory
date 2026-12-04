set -eu
cd /home/ubuntu/agent-observatory
export TMPDIR="$PWD/.work/runtime"
export PIP_CACHE_DIR="$PWD/.work/pip-cache"
mkdir -p "$TMPDIR" "$PIP_CACHE_DIR" runtime/temporary
python3 -m venv .venv-platform
.venv-platform/bin/python -m pip install --disable-pip-version-check -r requirements.lock.txt
.venv-platform/bin/python -m pip install --disable-pip-version-check --no-deps -e .
.venv-platform/bin/python -m backend.check_install
