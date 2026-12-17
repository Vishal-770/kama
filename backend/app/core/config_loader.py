from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

import jsonschema
import yaml

CONFIG_DIR = Path(__file__).resolve().parents[2] / "config"

SCHEMAS: dict[str, dict[str, Any]] = {
    "enums": {"type": "object", "minProperties": 1},
    "account_types": {
        "type": "object",
        "required": ["effective_from", "dormancy_months", "types"],
        "properties": {
            "effective_from": {"type": "string"},
            "dormancy_months": {"type": "integer", "minimum": 1},
            "types": {"type": "object", "minProperties": 1},
        },
    },
    "status_machine": {
        "type": "object",
        "required": ["transitions"],
        "properties": {"transitions": {"type": "object"}},
    },
    "limits_and_fees": {
        "type": "object",
        "required": ["rules"],
        "properties": {"rules": {"type": "array", "minItems": 1}},
    },
    "required_fields_by_channel": {"type": "object", "minProperties": 1},
    "allowed_tables": {
        "type": "object",
        "required": ["allowed_tables"],
        "properties": {"allowed_tables": {"type": "array", "items": {"type": "string"}}},
    },
    "institutions": {
        "type": "object",
        "required": ["institutions", "physical_points"],
    },
    "schemes": {
        "type": "object",
        "required": ["schemes"],
        "properties": {"schemes": {"type": "array"}},
    },
    "identity_requirements": {
        "type": "object",
        "required": ["allow_synthetic_prefix", "rules"],
    },
    "behaviors": {
        "type": "object",
        "required": ["profiles"],
    },
    "personas": {
        "type": "object",
        "required": ["personas"],
    },
}


class ConfigError(RuntimeError):
    """Raised when a sandbox YAML config fails validation."""


@lru_cache(maxsize=64)
def get_config(name: str) -> dict[str, Any]:
    path = CONFIG_DIR / f"{name}.yaml"
    if not path.exists():
        raise ConfigError(f"Missing config file: {path.name}")
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise ConfigError(f"Invalid YAML in {path.name}: {exc}") from exc
    if not isinstance(data, dict):
        raise ConfigError(f"Config {path.name} must be a YAML mapping")
    schema = SCHEMAS.get(name)
    if schema:
        try:
            jsonschema.validate(instance=data, schema=schema)
        except jsonschema.ValidationError as exc:
            raise ConfigError(f"Config validation failed in {path.name}: {exc.message}") from exc
    return data


def reload_configs() -> None:
    get_config.cache_clear()
    config_version_hash.cache_clear()


@lru_cache(maxsize=1)
def config_version_hash() -> str:
    digest = hashlib.sha256()
    for path in sorted(CONFIG_DIR.glob("*.yaml")):
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()[:16]


def _parse_iso(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def effective_limits(at_time: datetime | None = None) -> dict[str, Any]:
    ts = at_time or datetime.now(UTC)
    rules = get_config("limits_and_fees")["rules"]
    selected = rules[0]
    for row in rules:
        start = _parse_iso(row["effective_from"])
        end = _parse_iso(row["effective_to"]) if row.get("effective_to") else None
        if start <= ts and (end is None or ts < end):
            selected = row
    return selected


def to_ist_iso(dt: datetime) -> str:
    from datetime import timedelta, timezone

    ist = timezone(timedelta(hours=5, minutes=30))
    aware = dt if dt.tzinfo else dt.replace(tzinfo=UTC)
    return aware.astimezone(ist).isoformat()
