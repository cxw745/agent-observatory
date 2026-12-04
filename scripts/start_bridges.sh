set -eu
cd "$(dirname "$0")/.."
mkdir -p .work/bridges
ssh -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=10 \
    -N -L 127.0.0.1:18331:127.0.0.1:8031 A40-123 > .work/bridges/model.log 2>&1 &
MODEL_BRIDGE_PID=$!
printf '%s\n' "$MODEL_BRIDGE_PID" > .work/bridges/model.pid
ssh -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=10 \
    -N -L 127.0.0.1:18765:127.0.0.1:8765 -L 127.0.0.1:18766:127.0.0.1:8766 \
    -R 127.0.0.1:18331:127.0.0.1:18331 cxw-745 > .work/bridges/platform.log 2>&1 &
PLATFORM_BRIDGE_PID=$!
printf '%s\n' "$PLATFORM_BRIDGE_PID" > .work/bridges/platform.pid
printf '模型连接进程：%s\n平台连接进程：%s\n页面地址：http://127.0.0.1:18765\nOpik页面：http://127.0.0.1:18766\n' "$MODEL_BRIDGE_PID" "$PLATFORM_BRIDGE_PID"
wait "$MODEL_BRIDGE_PID" "$PLATFORM_BRIDGE_PID"
