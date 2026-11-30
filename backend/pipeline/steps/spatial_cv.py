"""S17 (Phase 2): spatial block cross-validation with a nested model choice, and Moran's I on residuals.

The random holdout in S15 hides POIs anywhere, so a hidden laundry usually keeps visible neighbours and
the model is also chosen on that same holdout. This step is the stricter test (backend-plan §8.2):

  * Core built-up cells are grouped into H3 res-6 blocks (≈36 km²; res 7 when a region has too few
    blocks) and the blocks are dealt into folds of similar size.
  * For each outer fold the test cells are that fold's cells. Training cells are built-up cells with a
    complete catchment that lie more than k rings (the business type's catchment ring) from every test
    cell, so no training catchment overlaps a test cell. Test POIs are removed before any count is used.
  * Model choice is nested: GLM vs kNN is picked by recall@25 % on inner folds (the other outer folds),
    never on the outer test fold. The chosen model is refit on the whole outer training set.
  * Out-of-fold scores are pooled into one recall curve per business type, then averaged across types
    (macro), against the population-only and random baselines.
  * Moran's I (H3 ring-1 neighbours, row-standardised, 999 permutations) on the per-cell counts and on the
    final GLM residuals: clustered residuals mean a spatial driver is still missing.

Writes interim/<region>/spatial_cv.json; S18 export copies it into methodology.json as `spatial_cv`.
"""

from __future__ import annotations

import json

import h3
import numpy as np
import pandas as pd
from pyproj import Transformer
from scipy import sparse

from pipeline.config import METRIC_CRS, WGS84, Region, interim_dir, load_business_types
from pipeline.spatial import RES9_SPACING_M, disk_matrix, ring_for_radius
from pipeline.steps.model import HEADLINE_K, K_VALUES, _design, _fit_glm, _peers, _recall_curve

N_FOLDS = 5
BLOCK_RESOLUTIONS = (6, 7)  # coarsest first; finer only when there are fewer than 2 blocks per fold
MORAN_PERMUTATIONS = 999
SEED = 2026
HEAD = K_VALUES.index(HEADLINE_K)


def block_folds(cells: list[str], n_folds: int = N_FOLDS, seed: int = SEED) -> tuple[np.ndarray, int, int]:
    """Fold id per cell from H3 parent blocks, dealt largest-first into the lightest fold."""
    for res in BLOCK_RESOLUTIONS:
        blocks = np.array([h3.cell_to_parent(c, res) for c in cells])
        uniq, inverse, counts = np.unique(blocks, return_inverse=True, return_counts=True)
        if len(uniq) >= 2 * n_folds:
            break
    rng = np.random.default_rng(seed)
    tie = rng.random(len(uniq))
    order = sorted(range(len(uniq)), key=lambda b: (-counts[b], tie[b]))
    load = np.zeros(n_folds)
    fold_of_block = np.empty(len(uniq), dtype=int)
    for b in order:
        target = int(np.argmin(load))
        fold_of_block[b] = target
        load[target] += counts[b]
    return fold_of_block[inverse], res, len(uniq)


def neighbour_weights(cells: list[str]) -> sparse.csr_matrix:
    """Row-standardised H3 ring-1 contiguity among `cells` (cells without neighbours get an empty row)."""
    index = {c: i for i, c in enumerate(cells)}
    rows, cols = [], []
    for i, cell in enumerate(cells):
        for n in h3.grid_ring(cell, 1):
            j = index.get(n)
            if j is not None:
                rows.append(i)
                cols.append(j)
    w = sparse.csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(len(cells), len(cells)))
    degree = np.asarray(w.sum(axis=1)).ravel()
    inv = np.divide(1.0, degree, out=np.zeros_like(degree), where=degree > 0)
    return sparse.diags(inv) @ w


def morans_i(values: np.ndarray, w: sparse.csr_matrix, permutations: int = MORAN_PERMUTATIONS, seed: int = SEED):
    """Global Moran's I with a one-sided permutation pseudo p-value (positive autocorrelation)."""
    has_neighbours = np.asarray(w.sum(axis=1)).ravel() > 0
    z = values - values.mean()
    denom = float(z @ z)
    if denom == 0 or has_neighbours.sum() < 3:
        return None, None
    s0 = float(has_neighbours.sum())  # row-standardised: every row with neighbours sums to 1
    n = len(values)
    stat = n / s0 * float(z @ (w @ z)) / denom
    rng = np.random.default_rng(seed)
    exceed = 0
    for _ in range(permutations):
        zp = rng.permutation(z)
        if n / s0 * float(zp @ (w @ zp)) / denom >= stat:
            exceed += 1
    return round(stat, 3), round((exceed + 1) / (permutations + 1), 3)


def run(region: Region) -> None:
    out = interim_dir(region.id)
    f = pd.read_parquet(out / "features.parquet")
    cells = f["h3_index"].tolist()
    x_m, y_m = Transformer.from_crs(WGS84, METRIC_CRS, always_xy=True).transform(f["lng"].values, f["lat"].values)
    xy = np.column_stack([x_m, y_m])
    built = f["built_up"].to_numpy()
    universe = np.flatnonzero(f["in_core"].to_numpy() & built)
    in_universe = np.zeros(len(f), dtype=bool)
    in_universe[universe] = True
    fold_u, block_res, n_blocks = block_folds([cells[i] for i in universe])
    fold = np.full(len(f), -1)
    fold[universe] = fold_u
    w = neighbour_weights([cells[i] for i in universe])

    scope = [bt for bt in load_business_types() if bt.get("in_hackathon_scope")]
    matrices: dict[int, tuple] = {}
    rows = []
    pooled = {m: np.zeros(len(K_VALUES)) for m in ("model", "glm", "knn", "population")}
    counted = 0

    for bt in scope:
        bid = bt["id"]
        k = ring_for_radius(bt["catchment_m"].get("initial"))
        if k not in matrices:
            matrices[k] = disk_matrix(cells, k)
        disk, complete = matrices[k]
        y = f.get(f"biz_{bid}", pd.Series(0.0, index=f.index)).to_numpy(dtype=float)
        x, _ = _design(f, k, bt)
        names = list(x.columns)
        demand_cols = [i for i, n in enumerate(names) if n != "log_other_business" and not n.startswith("log_sub_")]
        pop_k = f[f"pop_total__k{k}"].to_numpy()
        trainable = built & complete
        exclude_m = 2 * k * RES9_SPACING_M

        def score(
            test_mask: np.ndarray,
            method: str,
            disk=disk,
            y=y,
            x=x,
            trainable=trainable,
            demand_cols=demand_cols,
            exclude_m=exclude_m,
        ) -> np.ndarray:
            """Fit on cells away from `test_mask` and score every test cell (catchment Expected)."""
            near_test = np.asarray(disk @ test_mask.astype(float)).ravel() > 0  # within k rings, incl. itself
            train_idx = np.flatnonzero(trainable & ~near_test)
            test_idx = np.flatnonzero(test_mask)
            y_seen = np.where(test_mask, 0.0, y)  # held-out POIs never enter any count
            mu, sd = x.iloc[train_idx].mean(), x.iloc[train_idx].std().replace(0, 1.0)
            z = ((x - mu) / sd).to_numpy()
            if method == "glm":
                glm = _fit_glm(z[train_idx], y_seen[train_idx])
                pred = np.where(built, glm.predict(z), 0.0)
                return np.asarray(disk @ pred).ravel()[test_idx]
            pool = np.intersect1d(train_idx, universe)
            peers = _peers(z[:, demand_cols], xy, test_idx, pool, exclude_m)
            existing_seen = np.asarray(disk @ y_seen).ravel()
            vals = np.where(peers >= 0, existing_seen[np.maximum(peers, 0)], np.nan)
            with np.errstate(all="ignore"):
                return np.nan_to_num(np.nanmean(vals, axis=1), nan=0.0)

        oof = {m: np.zeros(len(f)) for m in ("model", "glm", "knn")}
        chosen_per_fold = []
        for g in range(N_FOLDS):
            outer_test = fold == g
            if not outer_test.any():
                continue
            # Inner folds: the other outer folds, scored with the outer test fold also kept out of training.
            inner_scores = {"glm": np.zeros(len(f)), "knn": np.zeros(len(f))}
            inner_cells = np.zeros(len(f), dtype=bool)
            for h in range(N_FOLDS):
                inner_test = fold == h
                if h == g or not inner_test.any():
                    continue
                inner_cells |= inner_test
                keep_out = inner_test | outer_test
                kept = np.flatnonzero(keep_out)
                is_inner = inner_test[kept]
                for method in ("glm", "knn"):
                    # score() returns a value for every kept-out cell; only the inner test cells count here.
                    inner_scores[method][kept[is_inner]] = score(keep_out, method)[is_inner]
            idx = np.flatnonzero(inner_cells)
            inner_recall = {m: _recall_curve(inner_scores[m][idx], y[idx])[HEAD] for m in ("glm", "knn")}
            chosen = "glm" if inner_recall["glm"] >= inner_recall["knn"] else "knn"
            chosen_per_fold.append(chosen)
            test_idx = np.flatnonzero(outer_test)
            for method in ("glm", "knn"):
                oof[method][test_idx] = score(outer_test, method)
            oof["model"][test_idx] = oof[chosen][test_idx]

        hidden = y[universe]
        curves = {m: _recall_curve(oof[m][universe], hidden) for m in ("model", "glm", "knn")}
        curves["population"] = _recall_curve(pop_k[universe], hidden)
        if hidden.sum() > 0:
            for m in pooled:
                pooled[m] += curves[m]
            counted += 1

        # Moran's I on the per-cell counts and on the residuals of the production GLM (all trainable cells).
        tr = np.flatnonzero(trainable)
        mu, sd = x.iloc[tr].mean(), x.iloc[tr].std().replace(0, 1.0)
        z_all = ((x - mu) / sd).to_numpy()
        glm = _fit_glm(z_all[tr], y[tr])
        resid = y[universe] - glm.predict(z_all[universe])
        count_i, count_p = morans_i(y[universe], w)
        resid_i, resid_p = morans_i(resid, w)

        rows.append(
            {
                "business_id": bid,
                "name": bt["name"],
                "pois": int(hidden.sum()),
                "ring": k,
                "model_recall_at_25": round(100 * curves["model"][HEAD], 1),
                "glm_recall_at_25": round(100 * curves["glm"][HEAD], 1),
                "knn_recall_at_25": round(100 * curves["knn"][HEAD], 1),
                "population_recall_at_25": round(100 * curves["population"][HEAD], 1),
                "chosen_per_fold": chosen_per_fold,
                "count_morans_i": count_i,
                "count_morans_p": count_p,
                "residual_morans_i": resid_i,
                "residual_morans_p": resid_p,
            }
        )
        print(
            f"  {bid:12s} ring {k}: recall@{HEADLINE_K}% model {rows[-1]['model_recall_at_25']:4.1f} "
            f"(glm {rows[-1]['glm_recall_at_25']:4.1f}, knn {rows[-1]['knn_recall_at_25']:4.1f}) "
            f"population {rows[-1]['population_recall_at_25']:4.1f} · picks {''.join(c[0] for c in chosen_per_fold)}"
            f" · Moran's I counts {count_i} residuals {resid_i} (p {resid_p})"
        )

    curve = {m: pooled[m] / max(counted, 1) for m in pooled}
    report = {
        "status": "measured",
        "method": (
            f"{N_FOLDS}-fold spatial block cross-validation on H3 res-{block_res} blocks ({n_blocks} blocks). "
            "Training cells within the catchment ring of a test cell are excluded, and the model (GLM or kNN) is "
            "chosen inside each fold on the other folds, never on the test fold."
        ),
        "folds": N_FOLDS,
        "block_resolution": block_res,
        "blocks": n_blocks,
        "k_values": K_VALUES,
        "series": [
            {
                "key": "model",
                "label": "Citylyst (model chosen inside each fold)",
                "recall_pct": [round(100 * v, 1) for v in curve["model"]],
            },
            {
                "key": "population",
                "label": "Population density only",
                "recall_pct": [round(100 * v, 1) for v in curve["population"]],
            },
            {"key": "random", "label": "Random", "recall_pct": [float(k) for k in K_VALUES]},
        ],
        "headline": {
            "k": HEADLINE_K,
            "model_recall_pct": round(100 * curve["model"][HEAD], 1),
            "population_recall_pct": round(100 * curve["population"][HEAD], 1),
            "random_recall_pct": float(HEADLINE_K),
            "lift_vs_population": round(curve["model"][HEAD] / max(curve["population"][HEAD], 1e-9), 2),
        },
        "by_business": rows,
        "note": (
            f"Measured on {region.name}. Out-of-fold scores pooled per business type, then averaged across "
            f"{counted} types. Whole areas are hidden at once, so this is stricter than the random holdout: it asks "
            "whether the model finds businesses in a part of the city it has never seen. Moran's I near 0 on the "
            "residuals means no spatial pattern is left unexplained; positive and significant (p < 0.05) means a "
            "spatial driver is still missing. Feasibility only; the Gap is not validated."
        ),
    }
    (out / "spatial_cv.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    h = report["headline"]
    print(
        f"\n  spatial CV recall@{HEADLINE_K}%: model {h['model_recall_pct']}%, population "
        f"{h['population_recall_pct']}%, random {HEADLINE_K}% (lift ×{h['lift_vs_population']}); "
        f"{n_blocks} res-{block_res} blocks"
    )
