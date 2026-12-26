"""The daily-scores Lambda (terraform/aws/lambda/daily_scores.py), loaded by path."""

import importlib.util
import io
import json
import urllib.error
from pathlib import Path

import pytest

PATH = Path(__file__).resolve().parents[1] / "daily_scores.py"

EVENT = {"event_type": "daily.finished", "day": 12, "name": "Salty Otter", "score": 4200, "time_up": True, "seconds": 180}


@pytest.fixture
def lam(monkeypatch):
    spec = importlib.util.spec_from_file_location("daily_scores_lambda", PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    monkeypatch.setenv("WEBHOOK_PARAM", "/poker-crash/discord/daily-scores-webhook")

    class Ssm:
        value = "https://discord.example/api/webhooks/1/abc"
        calls = 0
        error = None

        def get_parameter(self, **kw):
            if Ssm.error:
                raise Ssm.error
            Ssm.calls += 1
            assert kw == {"Name": "/poker-crash/discord/daily-scores-webhook", "WithDecryption": True}
            return {"Parameter": {"Value": Ssm.value}}

    mod._ssm = Ssm()
    mod.ssm_stub = Ssm
    return mod


def record(mid, event):
    return {"messageId": mid, "body": event if isinstance(event, str) else json.dumps(event)}


def never(*a, **k):
    raise AssertionError("must not post")


def test_format(lam):
    base = "🌊 **Salty Otter** scored **4,200** in Daily Tide #12"
    assert lam.format_message(EVENT) == base
    full = {**EVENT, "hand": "full house", "chain": 3}
    assert lam.format_message(full) == base + " · best hand: full house · 3-chain"
    lost = {**full, "time_up": False, "seconds": 92}
    assert lam.format_message(lost) == base + " · best hand: full house · 3-chain · the tide won after 1:32"
    assert "\\@everyone" in lam.format_message({**EVENT, "name": "@everyone"})
    assert lam.format_message({"event_type": "future.thing"}) is None


def test_handler_posts_with_allowed_mentions_and_user_agent(lam, monkeypatch):
    sent = []
    monkeypatch.setattr(lam.urllib.request, "urlopen", lambda req, timeout: sent.append((req, timeout)) or io.BytesIO(b""))
    assert lam.handler({"Records": [record("1", EVENT), record("2", EVENT)]}) == {"batchItemFailures": []}
    [(req, timeout), _] = sent
    assert timeout == 5 and req.full_url == lam.ssm_stub.value
    body = json.loads(req.data)
    assert body["allowed_mentions"] == {"parse": []} and "Salty Otter" in body["content"]
    assert req.get_header("User-agent") == "poker-crash-daily-scores/1.0"
    lam.handler({"Records": [record("3", EVENT)]})
    assert lam.ssm_stub.calls == 1  # cached across invocations


def test_failures_are_reported_per_record(lam, monkeypatch, caplog):
    def fake_urlopen(req, timeout):
        content = json.loads(req.data)["content"]
        for marker, code in (("BAD429", 429), ("BAD503", 503), ("BAD404", 404)):
            if marker in content:
                raise urllib.error.HTTPError(req.full_url, code, "no", {}, None)
        if "BADNET" in content:
            raise urllib.error.URLError(f"cannot reach {req.full_url}")
        return io.BytesIO(b"")

    monkeypatch.setattr(lam.urllib.request, "urlopen", fake_urlopen)
    names = ["GOOD", "BAD429", "BAD503", "BADNET", "BAD404"]
    records = [record(name, {**EVENT, "name": name}) for name in names]
    records += [record("garbage", "not json"), record("list", "[]"), record("short", {"event_type": "daily.finished"})]
    records += [record("unknown", {"event_type": "x"})]
    out = lam.handler({"Records": records})
    assert out == {"batchItemFailures": [{"itemIdentifier": n} for n in ("BAD429", "BAD503", "BADNET")]}
    assert "webhooks/1/abc" not in caplog.text


@pytest.mark.parametrize("value", ["unset", ""])
def test_unset_webhook_drops_events(lam, monkeypatch, value):
    lam.ssm_stub.value = value
    monkeypatch.setattr(lam.urllib.request, "urlopen", never)
    assert lam.handler({"Records": [record("1", EVENT)]}) == {"batchItemFailures": []}


def test_unreadable_parameter_retries_the_batch(lam, monkeypatch):
    lam.ssm_stub.error = RuntimeError("throttled")
    monkeypatch.setattr(lam.urllib.request, "urlopen", never)
    out = lam.handler({"Records": [record("1", EVENT), record("2", EVENT)]})
    assert out == {"batchItemFailures": [{"itemIdentifier": "1"}, {"itemIdentifier": "2"}]}
