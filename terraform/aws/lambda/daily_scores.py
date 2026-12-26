"""Posts finished Daily Tide scores (SQS -> this Lambda) to a Discord channel through a webhook.

Stdlib + boto3 only (boto3 ships in the Lambda runtime), so there is no build step.

Event schema contract: the messages are produced by the score intake (services/intake/handler.ts) as JSON:
  daily.finished: occurred_at, day (int), name (a nickname from a fixed list), score (int), hand (the best hand's
                  name), chain (int), time_up (false when the tide won), seconds (whole seconds played)
hand is omitted when no hand was made, chain when it is below 2. Unknown event types are ignored (logged, not
posted). format_message must be kept in sync with this schema.
"""

import json
import logging
import os
import re
import urllib.error
import urllib.request

log = logging.getLogger()
log.setLevel(logging.INFO)

# Discord/Cloudflare rejects urllib's default User-Agent.
USER_AGENT = "poker-crash-daily-scores/1.0"
TIMEOUT_SECONDS = 5

_webhook_url: str | None = None
_ssm = None


def escape_markdown(text: str) -> str:
    """Neutralize Discord markdown (and the mention/link syntax built on it)."""
    return re.sub(r"([\\*_~`|>#\[\]()<@:-])", r"\\\1", text)


def format_message(event: dict) -> str | None:
    """The line to post, or None for an unknown event type. Raises for a malformed known event."""
    if event.get("event_type") != "daily.finished":
        log.info("ignoring event_type %r", event.get("event_type"))
        return None
    name = escape_markdown(str(event["name"]))
    text = f"🌊 **{name}** scored **{int(event['score']):,}** in Daily Tide #{int(event['day'])}"
    if event.get("hand"):
        text += f" · best hand: {escape_markdown(str(event['hand']))}"
    if event.get("chain"):
        text += f" · {int(event['chain'])}-chain"
    if not event["time_up"]:
        minutes, seconds = divmod(int(event["seconds"]), 60)
        text += f" · the tide won after {minutes}:{seconds:02}"
    return text


def format_body(body: str) -> str | None:
    """Raises ValueError (or TypeError/KeyError) for a body that can't be understood."""
    event = json.loads(body)
    if not isinstance(event, dict):
        raise ValueError("message is not a JSON object")
    return format_message(event)


def _get_webhook() -> str:
    global _webhook_url, _ssm
    if _webhook_url is None:
        if _ssm is None:
            import boto3

            _ssm = boto3.client("ssm")
        value = _ssm.get_parameter(Name=os.environ["WEBHOOK_PARAM"], WithDecryption=True)["Parameter"]["Value"]
        if value in ("", "unset"):
            # Not cached, so setting the real URL takes effect without waiting for a cold start.
            return value
        _webhook_url = value
    return _webhook_url


def _post(url: str, content: str) -> None:
    body = json.dumps({"content": content[:2000], "allowed_mentions": {"parse": []}}).encode()
    headers = {"Content-Type": "application/json", "User-Agent": USER_AGENT}
    req = urllib.request.Request(url, data=body, method="POST", headers=headers)
    with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS):
        pass


def handler(event, context=None):
    records = event.get("Records", [])
    try:
        url = _get_webhook()
    except Exception:
        log.exception("could not read the webhook parameter")
        # Retry the whole batch: it is an infrastructure problem, not a bad message.
        return {"batchItemFailures": [{"itemIdentifier": r["messageId"]} for r in records]}
    if url in ("", "unset"):
        log.warning("daily scores webhook is not configured; dropping %d event(s)", len(records))
        return {"batchItemFailures": []}

    failures = []
    for record in records:
        try:
            content = format_body(record["body"])
        except (ValueError, TypeError, KeyError) as exc:
            # Malformed: retrying can't fix it, so drop it.
            log.error("dropping message %s: %s", record.get("messageId"), exc)
            continue
        if content is None:
            continue
        try:
            _post(url, content)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 or exc.code >= 500:
                log.warning("discord returned %s for %s; will retry", exc.code, record["messageId"])
                failures.append({"itemIdentifier": record["messageId"]})
            else:
                # 4xx (bad or revoked webhook): retrying won't help, but it deserves a loud log.
                log.error("discord rejected %s with %s; dropping", record["messageId"], exc.code)
        except Exception as exc:  # noqa: BLE001 - network errors, timeouts
            # Only the type: the message of some errors holds the URL, which is the secret.
            log.warning("posting %s failed: %s; will retry", record["messageId"], type(exc).__name__)
            failures.append({"itemIdentifier": record["messageId"]})
    return {"batchItemFailures": failures}
