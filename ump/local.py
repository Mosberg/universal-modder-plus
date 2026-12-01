"""Local LM Studio LLM/VLM support and Cline offloading.

  ump local doctor
  ump local models [--type llm|vlm|embeddings] [--json]
  ump local load <model> [--context 32768]
  ump local unload <model|--all>
  ump local chat "question" [--file X.txt] [--model ID] [--no-think]
  ump local vision "QA this image" --image shot.png [--json]
  ump local digest Logs/app.log --grep "error|exception|warn" --focus "crash cause"
  ump local delegate "task" --cwd <folder> [--worktree] [--plan]
  ump local bench <model> [<model>...] [--context 16384]
  ump local tune <model> --profile coding [--context 32768]
  ump local savings [--since YYYY-MM-DD]

The local script is stdlib-only and the model result is advisory. Verify diffs, tests, logs and
the running game before acting.
"""
from __future__ import annotations

from ump._scripts import load_script, register_passthrough, script_path


def tool_path():
    return script_path("lmstudio_tool.py")


def load_tool():
    return load_script("lmstudio_tool.py")


def register(sub):
    register_passthrough(
        sub,
        "local",
        "lmstudio_tool.py",
        "LM Studio / Cline: models, chat, VLM, digest, delegate and benchmarks",
        __doc__,
    )
