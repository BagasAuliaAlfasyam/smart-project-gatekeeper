"""Jalankan pipeline training dari command line.

    python backend/scripts/run_pipeline.py            # retrain hanya jika ada data baru
    python backend/scripts/run_pipeline.py --force    # paksa retrain
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.mlops import metadata_store, pipeline  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Jalankan pipeline MLOps")
    parser.add_argument("--force", action="store_true", help="paksa retraining walau data tidak berubah")
    parser.add_argument("--trigger", default="cli")
    args = parser.parse_args()

    metadata_store.init_db()
    result = pipeline.run_pipeline(trigger=args.trigger, force=args.force)
    print(json.dumps(result, indent=2, default=str))
    sys.exit(0 if result["status"] in {"succeeded", "skipped"} else 1)


if __name__ == "__main__":
    main()
