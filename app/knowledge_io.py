from pathlib import Path
import json

SUPPORTED_SOURCE_EXTENSIONS = {".txt", ".md"}
SUPPORTED_STRUCTURED_EXTENSIONS = {".json"}

def scan_data_directory(data_path: str):
    """
    Backwards compatible recursive scanner.
    Existing TXT/MD sources remain unchanged.
    JSON is an optional structured knowledge extension.
    """
    result = {"sources": [], "json_objects": []}
    base = Path(data_path)
    if not base.exists():
        return result

    for item in base.rglob("*"):
        if not item.is_file():
            continue
        suffix = item.suffix.lower()
        if suffix in SUPPORTED_SOURCE_EXTENSIONS:
            result["sources"].append(str(item))
        elif suffix in SUPPORTED_STRUCTURED_EXTENSIONS:
            try:
                with item.open("r", encoding="utf-8") as f:
                    result["json_objects"].append({
                        "path": str(item),
                        "content": json.load(f)
                    })
            except (json.JSONDecodeError, UnicodeDecodeError):
                continue
    return result
