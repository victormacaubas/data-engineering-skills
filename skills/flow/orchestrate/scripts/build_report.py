"""Write .orchestrate/<slug>/report.html for one finished build.

Run from the repo root:
    uv run --no-project build_report.py <slug> [--no-open]

Reads .orchestrate/<slug>/report.json and adds worker usage from the Claude Code
subagent transcripts of this project. That transcript format is internal to
Claude Code, so unreadable usage data removes the usage table and never fails
the run. Exit status is 0 when the report is written, 1 when the run folder or
report.json is not usable, and 2 for a refused slug.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import webbrowser
from collections.abc import Iterator
from dataclasses import dataclass, field
from html import escape
from pathlib import Path
from typing import Any

RUN_ROOT = Path(".orchestrate")
TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "build-report.html"
TEST_TYPES = ("unit", "integration", "property", "other")
RESULT_TONES = {
    "pass": "good",
    "approve": "good",
    "approve_with_comments": "good",
    "fail": "bad",
    "request_changes": "bad",
}
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")


class ReportError(Exception):
    """The run folder or report.json cannot produce a report."""


@dataclass
class WorkerUsage:
    agent: str
    model: str
    workers: int = 0
    tool_calls: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0


@dataclass
class Transcript:
    tool_ids: set[str] = field(default_factory=set)
    usage_by_message: dict[str, dict[str, Any]] = field(default_factory=dict)

    def total(self, key: str) -> int:
        return sum(usage.get(key) or 0 for usage in self.usage_by_message.values())


def is_safe_slug(slug: str) -> bool:
    return bool(slug) and not slug.startswith(".") and "/" not in slug


def load_run(slug: str) -> tuple[Path, dict[str, Any]]:
    folder = RUN_ROOT / slug
    if RUN_ROOT.is_symlink() or folder.is_symlink():
        raise ReportError(f"refusing to follow a symlink at {folder}")
    source = folder / "report.json"
    try:
        data = json.loads(source.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ReportError(f"{source} does not exist; write it first") from None
    except ValueError as error:
        raise ReportError(f"{source} is not valid JSON: {error}") from error
    if not isinstance(data, dict) or not data.get("title"):
        raise ReportError(f"{source} must be an object with a title")
    return folder, data


def transcript_root(repo: Path) -> Path:
    config = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
    return config / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(repo))


def records(path: Path) -> Iterator[dict[str, Any]]:
    with path.open(encoding="utf-8", errors="replace") as lines:
        for line in lines:
            try:
                record = json.loads(line)
            except ValueError:
                continue
            if isinstance(record, dict):
                yield record


def names_run_folder(path: Path, slug: str) -> bool:
    for record in records(path):
        if record.get("type") == "user":
            brief = json.dumps(record.get("message"), ensure_ascii=False)
            return f".orchestrate/{slug}/" in brief
    return False


def read_transcript(path: Path) -> Transcript:
    transcript = Transcript()
    for record in records(path):
        message = record.get("message")
        if record.get("type") != "assistant" or not isinstance(message, dict):
            continue
        if isinstance(message.get("usage"), dict):
            transcript.usage_by_message[str(message.get("id"))] = message["usage"]
        for block in message.get("content") or []:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                transcript.tool_ids.add(str(block.get("id")))
    return transcript


def read_meta(path: Path) -> dict[str, Any]:
    try:
        meta = json.loads(path.with_suffix(".meta.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return meta if isinstance(meta, dict) else {}


def collect_usage(root: Path, slug: str) -> list[WorkerUsage]:
    groups: dict[tuple[str, str], WorkerUsage] = {}
    for path in sorted(root.glob("*/subagents/agent-*.jsonl")):
        try:
            if not names_run_folder(path, slug):
                continue
            transcript = read_transcript(path)
        except OSError:
            continue
        meta = read_meta(path)
        key = (str(meta.get("agentType", "unknown")), str(meta.get("model", "unknown")))
        group = groups.setdefault(key, WorkerUsage(*key))
        group.workers += 1
        group.tool_calls += len(transcript.tool_ids)
        group.output_tokens += transcript.total("output_tokens")
        group.cached_tokens += transcript.total("cache_read_input_tokens")
    return sorted(groups.values(), key=lambda group: -group.output_tokens)


def text(value: object) -> str:
    return escape(str(value if value is not None else ""))


def entries(data: dict[str, Any], key: str) -> list[dict[str, Any]]:
    value = data.get(key) or []
    if not isinstance(value, list) or not all(isinstance(item, dict) for item in value):
        raise ReportError(f"report.json: {key} must be a list of objects")
    return value


def count_table(data: dict[str, Any], key: str) -> dict[str, int]:
    value = data.get(key) or {}
    if not isinstance(value, dict) or not all(type(n) is int for n in value.values()):
        raise ReportError(f"report.json: {key} must map names to whole numbers")
    return value


def section(title: str, body: str) -> str:
    return f"<section><h2>{title}</h2>{body}</section>" if body else ""


def stat(value: int, label: str) -> str:
    return f'<div class="stat"><b>{value:,}</b><span>{label}</span></div>'


def render_behaviors(items: list[dict[str, Any]]) -> str:
    cards = []
    for item in items:
        before = item.get("before")
        previous = (
            f'<p class="before"><i>Before</i>{text(before)}</p>' if before else ""
        )
        cards.append(
            f"<article><h3>{text(item.get('name'))}</h3>{previous}"
            f'<p class="after"><i>Now</i>{text(item.get("after"))}</p></article>'
        )
    return "".join(cards)


def render_tests(tests: dict[str, int]) -> str:
    known = [(name, tests.get(name, 0)) for name in TEST_TYPES]
    extra = [(name, count) for name, count in tests.items() if name not in TEST_TYPES]
    present = [(name, count) for name, count in known + extra if count > 0]
    largest = max((count for _, count in present), default=0)
    return "".join(
        f'<div class="bar"><span>{text(name)}</span>'
        f'<div><i style="width:{count / largest:.0%}"></i></div><b>{count}</b></div>'
        for name, count in present
    )


def render_results(items: list[dict[str, Any]]) -> str:
    rows = []
    for item in items:
        result = str(item.get("result", "not run"))
        tone = RESULT_TONES.get(result.lower(), "neutral")
        rows.append(
            f"<li><span>{text(item.get('name'))}</span>"
            f'<b class="{tone}">{text(result.replace("_", " "))}</b></li>'
        )
    return f'<ul class="rows">{"".join(rows)}</ul>' if rows else ""


def render_unverified(items: list[dict[str, Any]]) -> str:
    rows = "".join(
        f"<li><span>{text(item.get('name'))}</span><em>{text(item.get('reason'))}</em></li>"
        for item in items
    )
    return f'<ul class="rows">{rows}</ul>' if rows else ""


def render_usage(usage: list[WorkerUsage]) -> str:
    if not usage:
        return ""
    rows = "".join(
        f"<tr><td>{text(row.agent)}<small>{text(row.model)}</small></td>"
        f"<td>{row.workers:,}</td><td>{row.tool_calls:,}</td>"
        f"<td>{row.output_tokens:,}</td><td>{row.cached_tokens:,}</td></tr>"
        for row in usage
    )
    return (
        '<div class="scroll"><table><thead><tr><th>Worker</th><th>Agents</th>'
        "<th>Tool calls</th><th>Output tokens</th><th>Cached tokens read</th>"
        "</tr></thead>"
        f"<tbody>{rows}</tbody></table></div>"
        '<p class="note">Counts the workers whose brief names this run folder. '
        "The main session is not included.</p>"
    )


def render_page(template: str, data: dict[str, Any], usage: list[WorkerUsage]) -> str:
    tests = count_table(data, "tests")
    scenarios = count_table(data, "scenarios")
    stats = [stat(sum(tests.values()), "tests added")]
    if usage:
        stats += [
            stat(sum(row.workers for row in usage), "workers"),
            stat(sum(row.tool_calls for row in usage), "tool calls"),
            stat(sum(row.output_tokens for row in usage), "output tokens"),
        ]
    scenario_line = ", ".join(
        f"{count} {name.replace('_', ' ')}" for name, count in scenarios.items()
    )
    scenario_note = (
        f'<p class="note">Scenarios: {text(scenario_line)}</p>' if scenarios else ""
    )
    values = {
        "title": text(data["title"]),
        "summary": text(data.get("summary")),
        "stats": "".join(stats),
        "sections": "".join(
            [
                section("New behavior", render_behaviors(entries(data, "behaviors"))),
                section("Tests added", render_tests(tests) + scenario_note),
                section("Checks", render_results(entries(data, "checks"))),
                section("Reviews", render_results(entries(data, "reviews"))),
                section("Not verified", render_unverified(entries(data, "unverified"))),
                section("Build effort", render_usage(usage)),
            ]
        ),
    }
    return PLACEHOLDER.sub(lambda match: values[match[1]], template)


def main() -> int:
    parser = argparse.ArgumentParser(description="Write the HTML report of one build.")
    parser.add_argument("slug")
    parser.add_argument("--no-open", action="store_true", help="do not open a browser")
    args = parser.parse_args()
    if not is_safe_slug(args.slug):
        print(f"build_report.py: refusing slug {args.slug!r}", file=sys.stderr)
        return 2
    try:
        folder, data = load_run(args.slug)
        target = folder / "report.html"
        if target.is_symlink():
            raise ReportError(f"refusing to follow a symlink at {target}")
        usage = collect_usage(transcript_root(Path.cwd()), args.slug)
        page = render_page(TEMPLATE.read_text(encoding="utf-8"), data, usage)
        target.write_text(page, encoding="utf-8")
    except (ReportError, OSError) as error:
        print(f"build_report.py: {error}", file=sys.stderr)
        return 1
    workers = sum(row.workers for row in usage)
    print(
        f"wrote {target} ({workers} workers counted)"
        if usage
        else f"wrote {target} (no usage data)"
    )
    if not args.no_open:
        webbrowser.open(target.resolve().as_uri())
    return 0


if __name__ == "__main__":
    sys.exit(main())
