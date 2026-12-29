"""Evaluation metrics for the recommendation system.

Implements standard recommender system evaluation metrics without fabricating data:
- Category Hit Rate / Precision@K (measuring topical relevance)
- Catalog Coverage (measuring the proportion of items recommended across queries)
- Intra-List Category Consistency
- Evaluation on defined test ground-truth pairs/clusters
"""

from typing import Dict, Any, List, Set
import pandas as pd
import numpy as np


def evaluate_category_relevance(recommender, df: pd.DataFrame, top_k: int = 5) -> Dict[str, float]:
    """Evaluate how frequently recommended items belong to the same category

    as the seed product (Top-K Category Hit Rate and Precision@K).
    """
    precisions = []
    hits = []
    recommended_set: Set[int] = set()

    for _, row in df.iterrows():
        seed_id = int(row["product_id"])
        seed_cat = row["category"]

        recs = recommender.recommend(product_id=seed_id, top_n=top_k)
        if recs.empty:
            continue

        for r_id in recs["product_id"]:
            recommended_set.add(r_id)

        matching_cat_count = sum(recs["category"] == seed_cat)
        precisions.append(matching_cat_count / len(recs))
        hits.append(1.0 if matching_cat_count > 0 else 0.0)

    avg_precision_at_k = float(np.mean(precisions)) if precisions else 0.0
    hit_rate_at_k = float(np.mean(hits)) if hits else 0.0
    total_catalog_items = len(recommender.df) if getattr(recommender, "df", None) is not None else len(df)
    catalog_coverage = float(len(recommended_set) / total_catalog_items) if total_catalog_items > 0 else 0.0
    catalog_coverage = min(1.0, max(0.0, catalog_coverage))

    return {
        f"category_precision@{top_k}": round(avg_precision_at_k, 4),
        f"category_hit_rate@{top_k}": round(hit_rate_at_k, 4),
        "catalog_coverage": round(catalog_coverage, 4),
        "unique_items_recommended": len(recommended_set),
        "total_catalog_items": total_catalog_items,
    }


def evaluate_sample_benchmark(recommender, benchmark_cases: List[Dict[str, Any]], top_k: int = 5) -> Dict[str, float]:
    """Evaluate precision, recall, and hit-rate against explicit ground-truth benchmark pairs.

    Each test case format:
    {
        "seed_id": int,
        "seed_name": str,
        "expected_similar_ids": List[int]
    }
    """
    precisions = []
    recalls = []
    hits = []

    for case in benchmark_cases:
        seed_id = case["seed_id"]
        expected_ids = set(case["expected_similar_ids"])

        recs = recommender.recommend(product_id=seed_id, top_n=top_k)
        rec_ids = set(recs["product_id"].tolist())

        true_positives = len(rec_ids.intersection(expected_ids))
        precision = true_positives / len(rec_ids) if rec_ids else 0.0
        recall = true_positives / len(expected_ids) if expected_ids else 0.0

        precisions.append(precision)
        recalls.append(recall)
        hits.append(1.0 if true_positives > 0 else 0.0)

    return {
        f"benchmark_precision@{top_k}": round(float(np.mean(precisions)), 4),
        f"benchmark_recall@{top_k}": round(float(np.mean(recalls)), 4),
        f"benchmark_hit_rate@{top_k}": round(float(np.mean(hits)), 4),
    }


def compute_ndcg_at_k(recommended_ids: List[int], ground_truth_ids: Set[int], k: int = 5) -> float:
    """Compute Normalized Discounted Cumulative Gain at rank K (NDCG@K)."""
    rec_k = recommended_ids[:k]
    dcg = 0.0
    for idx, pid in enumerate(rec_k):
        if pid in ground_truth_ids:
            dcg += 1.0 / np.log2(idx + 2)  # idx+2 because rank is 1-indexed

    # Ideal DCG (all relevant items appear at the very top)
    num_relevant = min(k, len(ground_truth_ids))
    if num_relevant == 0:
        return 0.0
    idcg = sum(1.0 / np.log2(i + 2) for i in range(num_relevant))
    return float(dcg / idcg) if idcg > 0 else 0.0


def compute_precision_at_k(recommended_ids: List[int], ground_truth_ids: Set[int], k: int = 5) -> float:
    """Compute Precision@K."""
    rec_k = recommended_ids[:k]
    if not rec_k:
        return 0.0
    hits = sum(1 for pid in rec_k if pid in ground_truth_ids)
    return float(hits / len(rec_k))


def compute_recall_at_k(recommended_ids: List[int], ground_truth_ids: Set[int], k: int = 5) -> float:
    """Compute Recall@K."""
    if not ground_truth_ids:
        return 0.0
    rec_k = recommended_ids[:k]
    hits = sum(1 for pid in rec_k if pid in ground_truth_ids)
    return float(hits / len(ground_truth_ids))


def compute_mrr_at_k(recommended_ids: List[int], ground_truth_ids: Set[int], k: int = 5) -> float:
    """Compute Mean Reciprocal Rank (MRR@K)."""
    rec_k = recommended_ids[:k]
    for idx, pid in enumerate(rec_k):
        if pid in ground_truth_ids:
            return float(1.0 / (idx + 1))
    return 0.0


def compare_recommenders_ranking(
    df_products: pd.DataFrame,
    df_interactions: pd.DataFrame,
    test_ratio: float = 0.2,
    top_k: int = 5,
    alpha: float = 0.5,
) -> pd.DataFrame:
    """Perform train/test split on user interactions and benchmark

    Content-Based, Collaborative Filtering, and Hybrid Recommenders.
    """
    from src.recommender import ContentBasedRecommender, CollaborativeRecommender, HybridRecommender

    # Only consider users with at least 5 ratings to allow meaningful train/test split
    user_counts = df_interactions["user_id"].value_counts()
    eligible_users = user_counts[user_counts >= 5].index.tolist()
    if not eligible_users:
        raise ValueError("Not enough user interactions to perform evaluation.")

    np.random.seed(42)
    train_records = []
    test_records = []

    for uid in eligible_users:
        user_rows = df_interactions[df_interactions["user_id"] == uid].sample(frac=1.0, random_state=42)
        n_test = max(1, int(len(user_rows) * test_ratio))
        test_part = user_rows.iloc[:n_test]
        train_part = user_rows.iloc[n_test:]
        test_records.append(test_part)
        train_records.append(train_part)

    df_train = pd.concat(train_records).reset_index(drop=True)
    df_test = pd.concat(test_records).reset_index(drop=True)

    # Fit models on training split
    content_model = ContentBasedRecommender().fit(df_products)
    collab_model = CollaborativeRecommender().fit(df_products, df_train)
    hybrid_model = HybridRecommender(alpha=alpha).fit(df_products, df_train)

    metrics_accumulator = {
        "Content-Based Baseline": {"precision": [], "recall": [], "ndcg": [], "mrr": []},
        "Collaborative Filtering": {"precision": [], "recall": [], "ndcg": [], "mrr": []},
        f"Hybrid Model (α={alpha:.1f})": {"precision": [], "recall": [], "ndcg": [], "mrr": []},
    }

    for uid in eligible_users:
        user_test = df_test[df_test["user_id"] == uid]
        # Relevant items in test set (ratings >= 3.5)
        relevant_test_ids = set(user_test[user_test["rating"] >= 3.5]["product_id"].tolist())
        if not relevant_test_ids:
            continue

        user_train = df_train[df_train["user_id"] == uid]
        if user_train.empty:
            continue
        # Use top rated item in user's train history as seed for content / item-item
        top_seed_id = int(user_train.sort_values(by="rating", ascending=False).iloc[0]["product_id"])

        # 1. Content Recommender
        recs_content = content_model.recommend(product_id=top_seed_id, top_n=top_k)
        rec_c_ids = recs_content["product_id"].tolist() if not recs_content.empty else []

        # 2. Collaborative Recommender
        recs_collab = collab_model.recommend_for_user(user_id=uid, top_n=top_k)
        rec_cf_ids = recs_collab["product_id"].tolist() if not recs_collab.empty else []

        # 3. Hybrid Recommender
        recs_hybrid = hybrid_model.recommend(product_id=top_seed_id, top_n=top_k, alpha=alpha)
        rec_h_ids = recs_hybrid["product_id"].tolist() if not recs_hybrid.empty else []

        # Accumulate metrics
        for model_name, rec_ids in [
            ("Content-Based Baseline", rec_c_ids),
            ("Collaborative Filtering", rec_cf_ids),
            (f"Hybrid Model (α={alpha:.1f})", rec_h_ids),
        ]:
            metrics_accumulator[model_name]["precision"].append(compute_precision_at_k(rec_ids, relevant_test_ids, top_k))
            metrics_accumulator[model_name]["recall"].append(compute_recall_at_k(rec_ids, relevant_test_ids, top_k))
            metrics_accumulator[model_name]["ndcg"].append(compute_ndcg_at_k(rec_ids, relevant_test_ids, top_k))
            metrics_accumulator[model_name]["mrr"].append(compute_mrr_at_k(rec_ids, relevant_test_ids, top_k))

    comparison_rows = []
    for model_name, m_dict in metrics_accumulator.items():
        comparison_rows.append({
            "Recommendation Strategy": model_name,
            f"Precision@{top_k}": round(float(np.mean(m_dict["precision"])), 4),
            f"Recall@{top_k}": round(float(np.mean(m_dict["recall"])), 4),
            f"NDCG@{top_k}": round(float(np.mean(m_dict["ndcg"])), 4),
            f"MRR@{top_k}": round(float(np.mean(m_dict["mrr"])), 4),
        })

    return pd.DataFrame(comparison_rows)

