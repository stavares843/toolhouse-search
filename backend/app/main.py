import os
from contextlib import asynccontextmanager
from functools import lru_cache

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.search import ToolIndex, build_index

MAX_QUERY_LENGTH = 200


@lru_cache
def get_index() -> ToolIndex:
    return build_index()


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_index()  # load the model at startup instead of on the first request
    yield


app = FastAPI(title="Toolhouse Search", lifespan=lifespan)

allowed_origins = [
    o.strip().rstrip("/")
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["POST"],
    allow_headers=["Content-Type"],
)


class Query(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_QUERY_LENGTH)


@app.post("/search")
def search(query: Query, index: ToolIndex = Depends(get_index)):
    results, scores = index.search_with_scores(query.text)
    # `scores` has every tool's cosine similarity (keyed by tool id) so clients can show near misses
    return {"results": results, "scores": scores}
