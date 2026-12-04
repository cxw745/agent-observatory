import io
import shutil
import zipfile

import httpx

from backend.config import ROOT


SOURCES = [
    ("WhoWhen", "ag2ai/Agents_Failure_Attribution", "1bcbbd96ba563400cededae6189833b8ea59dcae"),
    ("RJudge", "Lordog/R-Judge", "83ce301da3ad50dd8b397e772863f5411c3d3dc2"),
]


def main():
    directory = ROOT / ".work/downloads"
    directory.mkdir(parents=True, exist_ok=True)
    with httpx.Client(follow_redirects=True, timeout=120, trust_env=False) as client:
        for name, repository, revision in SOURCES:
            destination = ROOT / "vendor" / name
            if destination.exists():
                print(f"{name}目录已存在，保留现有内容")
                continue
            response = client.get(f"https://codeload.github.com/{repository}/zip/{revision}")
            response.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
                archive.extractall(directory)
            extracted = directory / f"{repository.split('/')[1]}-{revision}"
            destination.parent.mkdir(exist_ok=True)
            shutil.move(str(extracted), destination)
            print(f"已准备{name}，版本{revision}")


if __name__ == "__main__":
    main()
