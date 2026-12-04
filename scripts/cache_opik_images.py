import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / ".work/images"


def prepare_image(item: tuple[str, str]):
    service, image = item
    archive = DIRECTORY / f"{service}.tar"
    log_path = ROOT / ".work/component_check" / f"image-{service}.log"
    with log_path.open("w") as log:
        print(f"下载镜像：{image}", flush=True)
        subprocess.run([
            str(ROOT / ".work/bin/crane"), "pull", "--platform", "linux/amd64",
            "--cache_path", str(DIRECTORY / "layers"), image, str(archive),
        ], env=os.environ, check=True, stdout=log, stderr=log)
        subprocess.run(["sudo", "docker", "load", "--input", str(archive)], check=True, stdout=log, stderr=log)
    archive.unlink()
    print(f"已导入镜像：{image}", flush=True)


def main():
    DIRECTORY.mkdir(parents=True, exist_ok=True)
    configured = subprocess.run(["bash", "scripts/manage_opik.sh", "config", "--format", "json"],
                                cwd=ROOT, check=True, capture_output=True, text=True)
    configuration = json.loads(configured.stdout)
    listed = subprocess.run(["sudo", "docker", "image", "ls", "--format", "{{.Repository}}:{{.Tag}}"],
                            check=True, capture_output=True, text=True)
    available = set(listed.stdout.splitlines())
    images = {}
    for service, parameters in configuration["services"].items():
        if parameters.get("profiles") and "opik" not in parameters["profiles"]:
            continue
        image = parameters["image"]
        if image.removeprefix("docker.io/") not in available:
            images[image] = service
    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [executor.submit(prepare_image, (service, image)) for image, service in images.items()]
        for future in futures:
            future.result()
    print("所需镜像均已准备完成", flush=True)


if __name__ == "__main__":
    main()
