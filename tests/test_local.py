"""LM Studio integration tests: stdlib API behavior, model selection and CLI passthrough."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import lmstudio_tool as lm  # noqa: E402


def test_base_url_normalisation():
    assert lm.LMStudio("localhost:1234/v1").base == "http://localhost:1234"
    assert lm.LMStudio("http://127.0.0.1:5000/").base == "http://127.0.0.1:5000"


def test_image_part_and_history(tmp_path):
    png = tmp_path / "a.png"
    png.write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 16)
    message = lm.user_message("inspect", [str(png)])
    assert message["content"][1]["image_url"]["url"].startswith("data:image/png;base64,")

    history = tmp_path / "history.json"
    lm.save_history(str(history), [{"role": "system", "content": "s"}, message])
    saved = json.loads(history.read_text(encoding="utf-8"))
    assert saved[1]["content"][1] == {"type": "text", "text": "[image omitted]"}
    assert lm.load_history(str(history), "s")[0]["role"] == "system"


def test_rejects_non_images(tmp_path):
    text = tmp_path / "x.txt"
    text.write_text("no")
    try:
        lm.image_part(str(text))
    except lm.LMError:
        return
    raise AssertionError("expected LMError")


def test_pick_prefers_loaded(monkeypatch):
    studio = lm.LMStudio()
    monkeypatch.delenv("LM_STUDIO_VLM_MODEL", raising=False)
    monkeypatch.setattr(studio, "models", lambda: [
        {"id": "a", "type": "llm", "state": "loaded"},
        {"id": "b", "type": "vlm", "state": "not-loaded"},
        {"id": "c", "type": "vlm", "state": "loaded"},
    ])
    assert studio.pick("vlm") == "c"
    assert studio.pick("llm") == "a"


def test_pick_uses_qwen_default(monkeypatch):
    studio = lm.LMStudio()
    monkeypatch.delenv("LM_STUDIO_MODEL", raising=False)
    monkeypatch.setattr(studio, "models", lambda: [
        {"id": "ibm/granite-4-micro", "type": "llm", "state": "not-loaded"},
        {"id": "qwen/qwen3.5-9b", "type": "vlm", "state": "not-loaded"},
    ])
    assert studio.pick("llm") == "qwen/qwen3.5-9b"


def test_vendor_sampling_profiles():
    coding = lm.sampling_fields("qwen35", "coding", 8192)
    coding = {field["key"]: field["value"] for field in coding}
    assert coding["llm.prediction.temperature"] == 0.6
    assert coding["llm.prediction.topKSampling"] == 20
    assert coding["llm.prediction.repeatPenalty"]["checked"] is False
    assert coding["llm.prediction.reasoning.enableThinking"] is True

    vision = lm.sampling_fields("qwen35", "vision")
    vision = {field["key"]: field["value"] for field in vision}
    assert vision["llm.prediction.reasoning.enableThinking"] is False
    assert "llm.prediction.reasoning.budgetTokens" not in vision


def test_thinking_toggle(monkeypatch):
    studio = lm.LMStudio()
    monkeypatch.setattr(studio, "models", lambda: [{"id": "q", "arch": "qwen35", "type": "vlm"}])
    assert lm.request_params(studio, "q", "vision")["reasoning_effort"] == "none"
    assert lm.request_params(studio, "q", "coding")["reasoning_effort"] == "medium"
    assert lm.request_params(studio, "q", "coding", think=False)["reasoning_effort"] == "none"


def test_prefilter_and_think_strip():
    text = "\n".join(["[1] ok", "[2] boot", "[3] Error: x", "[4] Error: x", "[5] tail"])
    filtered = lm.prefilter(text, "error", 0)
    assert "[3] Error: x" in filtered
    assert lm.THINK.sub("", "<think>hmm</think>\nAnswer").strip() == "Answer"
