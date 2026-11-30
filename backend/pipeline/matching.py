"""Cross-source de-duplication shared by the audit and anchor steps."""

from __future__ import annotations

import re
from collections.abc import Sequence

import numpy as np
import pandas as pd
from rapidfuzz import fuzz
from scipy.spatial import cKDTree


def norm_name(name: object) -> str:
    text = name if isinstance(name, str) else ""
    return re.sub(r"[^a-z0-9 ]+", " ", text.lower()).strip()


class UnionFind:
    def __init__(self, n: int):
        self.parent = np.arange(n)

    def find(self, i: int) -> int:
        while self.parent[i] != i:
            self.parent[i] = self.parent[self.parent[i]]
            i = self.parent[i]
        return i

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def name_similarity(a: str, b: str) -> float:
    return max(fuzz.token_set_ratio(a, b), fuzz.ratio(a.replace(" ", ""), b.replace(" ", "")))


def dedupe(
    names: Sequence[object],
    x: np.ndarray,
    y: np.ndarray,
    *,
    radius_m: float = 60.0,
    strict_sim: float = 85.0,
    near_m: float = 20.0,
    near_sim: float = 60.0,
    unnamed_m: float = 25.0,
) -> np.ndarray:
    """Cluster ids: places within `radius_m` with similar names (or right on top of each other) merge."""
    n = len(names)
    if n < 2:
        return np.zeros(n, dtype=int)
    clean = [norm_name(v) for v in names]
    uf = UnionFind(n)
    for i, j in cKDTree(np.column_stack([x, y])).query_pairs(radius_m):
        dist = float(np.hypot(x[i] - x[j], y[i] - y[j]))
        if not clean[i] or not clean[j]:
            if dist <= unnamed_m:
                uf.union(i, j)
            continue
        sim = name_similarity(clean[i], clean[j])
        if sim >= strict_sim or (dist <= near_m and sim >= near_sim):
            uf.union(i, j)
    return pd.factorize(np.array([uf.find(i) for i in range(n)]))[0]
