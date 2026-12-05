import asyncio
from getpass import getpass

from backend.model_catalog import save_deepseek_credential


def main():
    model = asyncio.run(save_deepseek_credential(getpass("DeepSeek API Key: ")))
    print(f"DeepSeek 已配置：{model['name']}")


if __name__ == "__main__":
    main()
