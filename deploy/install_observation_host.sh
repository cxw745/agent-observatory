set -eu
cd /home/ubuntu/agent-observatory
export TMPDIR="$PWD/.work/runtime"
mkdir -p "$TMPDIR"
sudo env TMPDIR="$TMPDIR" DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo docker version --format '{{.Server.Version}}'
sudo docker compose version
