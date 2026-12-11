"""Plan a thumbnail backfill from a local catalogue export. No networking or writes."""

import argparse
import hashlib
import json
import re
import stat
from io import BytesIO
from pathlib import Path

THUMBNAIL_WIDTH = 480
THUMBNAIL_HEIGHT = 270
THUMBNAIL_MAX_BYTES = 80 * 1024
HASH = re.compile(r"[0-9a-f]{64}")
GAME_ID = re.compile(r"mog-[0-9a-f]{64}")
VERSION = re.compile(r"[1-9][0-9]{0,8}")


def thumbnail_metadata(capture_root, object_path, version, source_hash):
    """Inspect an existing screenshot and produce the proposed versioned metadata."""
    from PIL import Image

    base = capture_root.resolve()
    file = (base / object_path).resolve()
    if not file.is_relative_to(base):
        raise ValueError("capture path falls outside the capture directory")
    if not stat.S_ISREG(file.stat().st_mode):
        raise ValueError("capture must be a regular file")
    with file.open("rb") as stream:
        data = stream.read(THUMBNAIL_MAX_BYTES + 1)
    if len(data) > THUMBNAIL_MAX_BYTES:
        raise ValueError("capture exceeds 80 KiB")
    try:
        with Image.open(BytesIO(data)) as image:
            if image.format != "WEBP" or image.size != (THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT):
                raise ValueError("capture must be a 480×270 WebP image")
            if getattr(image, "is_animated", False):
                raise ValueError("capture must be a still image")
            image.load()
    except Image.DecompressionBombError as error:
        raise ValueError("capture dimensions exceed the limit") from error
    return {
        "objectPath": object_path,
        "versionId": version,
        "sourceHash": source_hash,
        "sha256": hashlib.sha256(data).hexdigest(),
        "width": THUMBNAIL_WIDTH,
        "height": THUMBNAIL_HEIGHT,
        "mimeType": "image/webp",
        "bytes": len(data),
    }


def plan(records, capture_root=None):
    if not isinstance(records, list):
        raise ValueError("catalogue export must be a JSON array")
    jobs = []
    seen = set()
    for row in records:
        if not isinstance(row, dict) or row.get("source") != "creator" or row.get("status") != "approved":
            continue
        game_id = row.get("gameId")
        version = str(row.get("activeVersionId"))
        publication = row.get("publicationId")
        source_hash = row.get("sourceHash")
        if not (isinstance(game_id, str) and GAME_ID.fullmatch(game_id)
                and VERSION.fullmatch(version)
                and all(isinstance(value, str) and HASH.fullmatch(value) for value in (publication, source_hash))):
            raise ValueError("approved publication is missing its canonical ID, version or source hash")
        if game_id in seen:
            raise ValueError("catalogue contains more than one active row for a game")
        seen.add(game_id)
        object_path = f"game-thumbnails/{game_id}/{version}-{source_hash}.webp"
        metadata = row.get("thumbnail")
        if (isinstance(metadata, dict) and metadata.get("versionId") == version
                and metadata.get("sourceHash") == source_hash
                and metadata.get("objectPath") == object_path):
            continue
        job = {
            "gameId": game_id,
            "publicationId": publication,
            "versionId": version,
            "sourceHash": source_hash,
            "objectPath": object_path,
            "status": "capture-needed",
        }
        if capture_root:
            try:
                job["thumbnail"] = thumbnail_metadata(capture_root, object_path, version, source_hash)
                job["status"] = "validated-local"
            except FileNotFoundError:
                pass
            except (OSError, ValueError) as error:
                job["status"] = "invalid-local"
                job["error"] = str(error)
        jobs.append(job)
    return {"dryRun": True, "jobs": jobs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogue", type=Path, help="local JSON catalogue export")
    parser.add_argument("--captures", type=Path, help="optional local folder of WebP files to validate")
    args = parser.parse_args()
    try:
        result = plan(json.loads(args.catalogue.read_text(encoding="utf-8")), args.captures)
    except (OSError, ValueError) as error:
        parser.exit(2, f"{error}\n")
    print(json.dumps(result, indent=2))
    return int(any(job["status"] == "invalid-local" for job in result["jobs"]))


if __name__ == "__main__":
    raise SystemExit(main())
