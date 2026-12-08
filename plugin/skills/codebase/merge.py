"""Merge structural knowledge-graph.json with agent batch outputs in .uc/intermediate/."""

from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any


DEFAULT_EDGE_WEIGHTS: dict[str, float] = {
    "contains": 1.0,
    "inherits": 0.9,
    "implements": 0.9,
    "calls": 0.8,
    "exports": 0.8,
    "defines_schema": 0.8,
    "imports": 0.7,
    "deploys": 0.7,
    "migrates": 0.7,
    "depends_on": 0.6,
    "configures": 0.6,
    "triggers": 0.6,
}


def normalize_id(raw_id: str) -> str:
    return raw_id.replace("\\", "/").strip()


def write_json_atomic(target: Path, data: Any) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=str(target.parent), prefix=f".{target.name}.", suffix=".tmp"
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
            handle.write("\n")
        os.replace(tmp_name, target)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def infer_source_stem(file_path: str) -> str:
    stem = file_path
    for marker in ("/__tests__/", "/tests/", "/test/"):
        stem = stem.replace(marker, "/")
    for prefix in ("__tests__/", "tests/", "test/"):
        if stem.startswith(prefix):
            stem = stem[len(prefix) :]
    name = Path(stem).name
    for suffix in (".test.", ".spec."):
        if suffix in name:
            name = name.replace(suffix, ".")
    if name.startswith("test_") and name.endswith(".py"):
        name = name[len("test_") :]
    if name.endswith("_test.py"):
        name = name[: -len("_test.py")] + ".py"
    if name.endswith("_test.go"):
        name = name[: -len("_test.go")] + ".go"
    return Path(name).stem.lower()


def is_test_file(file_path: str) -> bool:
    lower = file_path.lower()
    base = Path(lower).name
    return (
        "/__tests__/" in lower
        or lower.startswith("__tests__/")
        or "/tests/" in lower
        or lower.startswith("tests/")
        or "/test/" in lower
        or lower.startswith("test/")
        or ".test." in base
        or ".spec." in base
        or (base.startswith("test_") and base.endswith(".py"))
        or base.endswith("_test.py")
        or base.endswith("_test.go")
    )


def merge_graph(root_dir: Path) -> Path:
    uc_dir = root_dir / ".uc"
    intermediate_dir = uc_dir / "intermediate"
    graph_path = uc_dir / "knowledge-graph.json"

    if not graph_path.exists():
        raise FileNotFoundError(f"Missing {graph_path}")

    graph = json.loads(graph_path.read_text(encoding="utf-8"))
    warnings: list[str] = []

    # Parser-derived nodes are authoritative: agents cannot add, delete, or alter structural fields
    nodes_by_id: dict[str, dict[str, Any]] = {}
    for node in graph.get("nodes", []):
        nid = normalize_id(node["id"])
        node["id"] = nid
        if "filePath" in node and isinstance(node["filePath"], str):
            node["filePath"] = node["filePath"].replace("\\", "/")
        nodes_by_id[nid] = node

    # Apply project-description.json if present
    desc_path = intermediate_dir / "project-description.json"
    if desc_path.exists():
        try:
            desc_data = json.loads(desc_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            warnings.append(f"Invalid JSON in project-description.json: {exc}")
            desc_data = None
        if isinstance(desc_data, dict) and isinstance(desc_data.get("description"), str):
            graph.setdefault("project", {})["description"] = desc_data["description"].strip()

    # Apply batch-*.json updates (never invent nodes/paths or alter structural fields)
    extra_edges: list[dict[str, Any]] = []
    if intermediate_dir.exists():
        for batch_file in sorted(intermediate_dir.glob("batch-*.json")):
            if batch_file.name == "batch-state.json":
                continue
            try:
                batch_data = json.loads(batch_file.read_text(encoding="utf-8"))
            except json.JSONDecodeError as exc:
                warnings.append(f"Invalid JSON in {batch_file.name}: {exc}")
                continue

            for upd in batch_data.get("nodeUpdates", []):
                if not isinstance(upd, dict):
                    continue
                nid = normalize_id(str(upd.get("id", "")))
                if nid not in nodes_by_id:
                    warnings.append(f"Rejected unknown/invented node ID '{nid}' in {batch_file.name}")
                    continue
                target_node = nodes_by_id[nid]
                if isinstance(upd.get("summary"), str):
                    target_node["summary"] = upd["summary"].strip()
                if isinstance(upd.get("tags"), list):
                    target_node["tags"] = sorted(
                        {str(t).strip() for t in upd["tags"] if str(t).strip()}
                    )
                if upd.get("complexity") in ("simple", "moderate", "complex"):
                    target_node["complexity"] = upd["complexity"]
                if isinstance(upd.get("languageNotes"), str) and upd["languageNotes"].strip():
                    target_node["languageNotes"] = upd["languageNotes"].strip()

            for edge in batch_data.get("edges", []):
                if isinstance(edge, dict):
                    extra_edges.append(edge)

    # Apply layers.json and tour.json if present, rejecting unknown node IDs
    valid_ids = set(nodes_by_id.keys())
    layers_path = intermediate_dir / "layers.json"
    if layers_path.exists():
        try:
            layers_data = json.loads(layers_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            warnings.append(f"Invalid JSON in layers.json: {exc}")
            layers_data = None
        if isinstance(layers_data, dict) and isinstance(layers_data.get("layers"), list):
            cleaned_layers = []
            for layer in layers_data["layers"]:
                if not isinstance(layer, dict):
                    warnings.append("Ignored non-object layer entry in layers.json")
                    continue
                kept = []
                for raw_id in layer.get("nodeIds", []):
                    nid = normalize_id(str(raw_id))
                    if nid not in valid_ids:
                        warnings.append(f"Rejected unknown node ID '{nid}' in layers.json")
                    elif nid not in kept:
                        kept.append(nid)
                cleaned_layers.append({**layer, "nodeIds": kept})
            graph["layers"] = cleaned_layers

    tour_path = intermediate_dir / "tour.json"
    if tour_path.exists():
        try:
            tour_data = json.loads(tour_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            warnings.append(f"Invalid JSON in tour.json: {exc}")
            tour_data = None
        if isinstance(tour_data, dict) and isinstance(tour_data.get("tour"), list):
            cleaned_tour = []
            for step in tour_data["tour"]:
                if not isinstance(step, dict):
                    warnings.append("Ignored non-object step entry in tour.json")
                    continue
                kept = []
                for raw_id in step.get("nodeIds", []):
                    nid = normalize_id(str(raw_id))
                    if nid not in valid_ids:
                        warnings.append(f"Rejected unknown node ID '{nid}' in tour.json")
                    elif nid not in kept:
                        kept.append(nid)
                cleaned_tour.append({**step, "nodeIds": kept})
            graph["tour"] = cleaned_tour

    # Link test files to source files via tested_by
    file_nodes = [
        n for n in nodes_by_id.values() if n.get("filePath") and n["id"].endswith(f":{n['filePath']}")
    ]
    non_test_by_stem: dict[str, list[str]] = {}
    for fn in file_nodes:
        fp = fn["filePath"]
        if not is_test_file(fp):
            stem = Path(fp).stem.lower()
            non_test_by_stem.setdefault(stem, []).append(fn["id"])

    test_edges: list[dict[str, Any]] = []
    for fn in file_nodes:
        fp = fn["filePath"]
        if is_test_file(fp):
            stem = infer_source_stem(fp)
            for src_id in non_test_by_stem.get(stem, []):
                test_edges.append(
                    {
                        "source": src_id,
                        "target": fn["id"],
                        "type": "tested_by",
                        "direction": "forward",
                        "weight": DEFAULT_EDGE_WEIGHTS["tested_by"]
                        if "tested_by" in DEFAULT_EDGE_WEIGHTS
                        else 0.5,
                    }
                )

    # Preserve parser-derived edges first; agent edges cannot overwrite or delete them
    edge_map: dict[tuple[str, str, str, str], dict[str, Any]] = {}

    def add_edge(raw_edge: dict[str, Any], from_parser: bool) -> None:
        src = normalize_id(str(raw_edge.get("source", "")))
        dst = normalize_id(str(raw_edge.get("target", "")))
        etype = str(raw_edge.get("type", "related"))
        direction = str(raw_edge.get("direction", "forward"))
        if src not in valid_ids or dst not in valid_ids or src == dst:
            if not from_parser:
                warnings.append(f"Rejected dangling/invalid agent edge {src} -> {dst}")
            return
        key = (src, dst, etype, direction)
        if key in edge_map:
            return
        weight = raw_edge.get("weight")
        if not isinstance(weight, (int, float)) or weight < 0 or weight > 1:
            weight = DEFAULT_EDGE_WEIGHTS.get(etype, 0.5)
        edge_obj: dict[str, Any] = {
            "source": src,
            "target": dst,
            "type": etype,
            "direction": direction,
            "weight": float(weight),
        }
        if isinstance(raw_edge.get("description"), str) and raw_edge["description"].strip():
            edge_obj["description"] = raw_edge["description"].strip()
        edge_map[key] = edge_obj

    for parser_edge in graph.get("edges", []):
        add_edge(parser_edge, from_parser=True)
    for agent_edge in extra_edges:
        add_edge(agent_edge, from_parser=False)
    for test_edge in test_edges:
        add_edge(test_edge, from_parser=True)

    graph["nodes"] = sorted(nodes_by_id.values(), key=lambda n: n["id"])
    graph["edges"] = sorted(
        edge_map.values(), key=lambda e: (e["source"], e["target"], e["type"])
    )

    out_path = intermediate_dir / "merged-graph.json"
    write_json_atomic(out_path, graph)

    # Merge code-lessons.json if present (rejecting invented file paths)
    lessons_src = intermediate_dir / "code-lessons.json"
    if lessons_src.exists():
        known_paths = {
            n["filePath"] for n in nodes_by_id.values() if isinstance(n.get("filePath"), str)
        }
        try:
            raw_lessons = json.loads(lessons_src.read_text(encoding="utf-8"))
            if isinstance(raw_lessons, dict):
                existing_lessons_path = uc_dir / "code-lessons.json"
                merged_lessons: dict[str, str] = {}
                if existing_lessons_path.exists():
                    loaded = json.loads(existing_lessons_path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        merged_lessons.update(
                            {k: str(v) for k, v in loaded.items() if k in known_paths}
                        )
                for fp, lesson in raw_lessons.items():
                    if fp not in known_paths:
                        warnings.append(f"Rejected unknown filePath '{fp}' in code-lessons.json")
                    elif isinstance(lesson, str):
                        merged_lessons[fp] = lesson
                write_json_atomic(existing_lessons_path, merged_lessons)
        except json.JSONDecodeError as exc:
            warnings.append(f"Invalid JSON in code-lessons.json: {exc}")

    write_json_atomic(intermediate_dir / "merge-warnings.json", {"warnings": warnings})
    return out_path


def main() -> int:
    target = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    out_path = merge_graph(target)
    print(f"Merged graph written to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
