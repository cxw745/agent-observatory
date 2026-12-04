import importlib.metadata
import sqlite3

from backend.jobs import algorithms


for package in ["fastapi", "autogen-agentchat", "ag2tracer", "stracetools", "networkx", "pandas"]:
    print(package, importlib.metadata.version(package))
connection = sqlite3.connect(":memory:")
connection.execute("CREATE VIRTUAL TABLE check_fts USING fts5(text)")
connection.close()
print("六个环节方法数量", len(algorithms))
