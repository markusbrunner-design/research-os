from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

BASE = Path(__file__).resolve().parent
STATIC = BASE / "static"
app = FastAPI(title="Research OS", version="2.0.2", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC), name="static")

@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")

@app.get("/{path:path}")
def static_fallback(path: str):
    candidate = (STATIC / path).resolve()
    if STATIC.resolve() in candidate.parents and candidate.is_file():
        return FileResponse(candidate)
    return FileResponse(STATIC / "index.html")
