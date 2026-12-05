set -eu
printf '工作台：http://127.0.0.1:18765\nOpik：http://127.0.0.1:18766\n'
exec ssh -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=10 \
    -N -L 127.0.0.1:18765:127.0.0.1:8765 -L 127.0.0.1:18766:127.0.0.1:8766 \
    cxw-745
