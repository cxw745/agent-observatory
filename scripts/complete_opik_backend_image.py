import hashlib
import json
import os
import subprocess
from pathlib import Path

import httpx


ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "comet-ml/opik/opik-backend"
IMAGE = f"ghcr.io/{REPOSITORY}:2.4.5"
CACHE = ROOT / ".work/images/layers"
CHUNK_SIZE = 8 * 1024 * 1024


def complete_layer(client: httpx.Client, token: str, layer: dict):
    destination = CACHE / layer["digest"]
    size = layer["size"]
    offset = destination.stat().st_size if destination.exists() else 0
    if offset > size:
        raise ValueError(f"镜像层长度超过清单：{layer['digest']}")
    print(f"准备镜像层 {layer['digest'][:19]}：{offset}/{size}", flush=True)
    while offset < size:
        end = min(offset + CHUNK_SIZE, size) - 1
        response = client.get(
            f"https://ghcr.io/v2/{REPOSITORY}/blobs/{layer['digest']}",
            headers={"Authorization": f"Bearer {token}", "Range": f"bytes={offset}-{end}"},
        )
        response.raise_for_status()
        if response.status_code != 206 or len(response.content) != end - offset + 1:
            raise ValueError(f"镜像服务没有返回请求的分段：{layer['digest']} {offset}-{end}")
        with destination.open("ab") as output:
            output.write(response.content)
        offset = end + 1
        print(f"镜像层 {layer['digest'][:19]}：{offset}/{size}", flush=True)
    with destination.open("rb") as source:
        actual = hashlib.file_digest(source, "sha256").hexdigest()
    if f"sha256:{actual}" != layer["digest"]:
        raise ValueError(f"镜像层摘要不符：{layer['digest']}")


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    environment = {**os.environ, "GODEBUG": "http2client=0"}
    manifest = subprocess.run(
        [str(ROOT / ".work/bin/crane"), "manifest", "--platform", "linux/amd64", IMAGE],
        check=True, capture_output=True, text=True, env=environment,
    )
    layers = json.loads(manifest.stdout)["layers"]
    transport = httpx.HTTPTransport(local_address="0.0.0.0")
    with httpx.Client(transport=transport, follow_redirects=True, timeout=httpx.Timeout(120, connect=10), trust_env=False) as client:
        response = client.get("https://ghcr.io/token", params={"service": "ghcr.io", "scope": f"repository:{REPOSITORY}:pull"})
        response.raise_for_status()
        token = response.json()["token"]
        for layer in layers:
            complete_layer(client, token, layer)
    archive = ROOT / ".work/images/backend-complete.tar"
    subprocess.run(
        [str(ROOT / ".work/bin/crane"), "pull", "--platform", "linux/amd64", "--cache_path", str(CACHE), IMAGE, str(archive)],
        check=True, env=environment,
    )
    subprocess.run(["sudo", "docker", "load", "--input", str(archive)], check=True)
    archive.unlink()
    print("Opik后端镜像已导入", flush=True)


if __name__ == "__main__":
    main()
