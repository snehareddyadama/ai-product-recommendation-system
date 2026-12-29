"""Comprehensive unit and integration tests for the AI-Powered Product Recommendation System.
"""

import os
import pytest
import pandas as pd
from src.data_preprocessing import load_and_preprocess_data, clean_text, get_dataset_statistics, load_interaction_data
from src.recommender import ContentBasedRecommender, CollaborativeRecommender, HybridRecommender
from src.evaluation import (
    evaluate_category_relevance,
    evaluate_sample_benchmark,
    compute_ndcg_at_k,
    compute_precision_at_k,
    compute_recall_at_k,
    compute_mrr_at_k,
    compare_recommenders_ranking,
)


@pytest.fixture
def sample_csv_path(tmp_path):
    """Fixture creating a temporary small CSV dataset including duplicates and missing values."""
    csv_file = tmp_path / "test_products.csv"
    data = """product_id,product_name,category,description,price,rating
1,Wireless Bluetooth Earbuds,Electronics,Noise cancelling in-ear wireless earphones with charging case,79.99,4.5
2,Over-Ear Wireless Headphones,Electronics,Comfortable noise cancelling over-ear headphones with Bluetooth,129.99,4.7
3,Mechanical Gaming Keyboard,Electronics,RGB backlit mechanical switches tactile gaming keyboard,89.99,4.6
4,Ergonomic Office Chair,Furniture,Mesh high-back executive desk chair with lumbar support,199.99,4.4
5,Standing Desk Converter,Furniture,Height adjustable workstation tabletop standing desk riser,149.99,4.3
6,Cast Iron Skillet,Home,Heavy duty pre-seasoned round skillet pan for stovetop,25.00,4.8
7,Wireless Bluetooth Earbuds,Electronics,Duplicate product that should be removed,79.99,4.5
8,Stainless Steel Chef Knife,Home,,45.00,
"""
    csv_file.write_text(data, encoding="utf-8")
    return str(csv_file)


def test_clean_text():
    """Test text cleaning and normalization."""
    assert clean_text("  Apple   iPhone 15! Pro...  ") == "apple iphone 15 pro"
    assert clean_text(None) == ""
    assert clean_text(1234) == "1234"


def test_data_preprocessing_deduplication_and_imputation(sample_csv_path):
    """Test data loading, schema validation, deduplication, and missing value imputation."""
    df = load_and_preprocess_data(sample_csv_path)

    # Total entries was 8, item 7 is duplicate name, so should be 7
    assert len(df) == 7

    # No duplicate product_ids
    assert df["product_id"].nunique() == len(df)

    # Imputed missing description and rating for product 8
    p8 = df[df["product_id"] == 8].iloc[0]
    assert p8["description"] == ""
    assert not pd.isna(p8["rating"])
    assert 0.0 <= p8["rating"] <= 5.0

    # Content soup created
    assert "content_soup" in df.columns
    assert len(df["content_soup"].iloc[0]) > 0


def test_dataset_statistics(sample_csv_path):
    """Test dataset statistics extraction."""
    df = load_and_preprocess_data(sample_csv_path)
    stats = get_dataset_statistics(df)
    assert stats["total_products"] == 7
    assert stats["total_categories"] == 3
    assert stats["avg_price"] > 0
    assert stats["avg_rating"] > 0


def test_recommendation_self_exclusion_and_no_duplicates(sample_csv_path):
    """Test that recommendations never contain the source product itself and have no duplicates."""
    df = load_and_preprocess_data(sample_csv_path)
    recommender = ContentBasedRecommender()
    recommender.fit(df)

    # Recommend for product_id 1 (Wireless Bluetooth Earbuds)
    recs = recommender.recommend(product_id=1, top_n=5)

    assert not recs.empty
    # Product 1 must NOT be in the recommendations
    assert 1 not in recs["product_id"].values

    # Check for no duplicates in recommendations
    assert len(recs["product_id"]) == len(recs["product_id"].unique())

    # Check required columns in recommendation output
    expected_cols = [
        "product_id",
        "product_name",
        "category",
        "price",
        "rating",
        "similarity_score",
        "similarity_pct",
        "explanation",
    ]
    for col in expected_cols:
        assert col in recs.columns


def test_top_k_recommendations_and_filtering(sample_csv_path):
    """Test top_n limit, category filter, and price filter."""
    df = load_and_preprocess_data(sample_csv_path)
    recommender = ContentBasedRecommender()
    recommender.fit(df)

    # Top 2 recommendation
    recs_top2 = recommender.recommend(product_id=1, top_n=2)
    assert len(recs_top2) == 2

    # Category filtering: only Electronics
    recs_elec = recommender.recommend(product_id=1, top_n=5, category_filter="Electronics")
    for cat in recs_elec["category"]:
        assert cat.lower() == "electronics"

    # Max price filtering: <= $100
    recs_budget = recommender.recommend(product_id=1, top_n=5, max_price=100.0)
    for price in recs_budget["price"]:
        assert price <= 100.0


def test_invalid_product_id_raises_error(sample_csv_path):
    """Test that requesting recommendations for a non-existent product ID raises ValueError."""
    df = load_and_preprocess_data(sample_csv_path)
    recommender = ContentBasedRecommender()
    recommender.fit(df)

    with pytest.raises(ValueError, match="not found in catalog"):
        recommender.recommend(product_id=99999)


def test_full_catalog_recommender():
    """Test recommender on actual data/products.csv."""
    data_file = "data/products.csv"
    assert os.path.exists(data_file)

    df = load_and_preprocess_data(data_file)
    assert len(df) >= 100

    recommender = ContentBasedRecommender()
    recommender.fit(df)

    # Recommend for iPhone (product_id 1)
    recs = recommender.recommend(product_id=1, top_n=5)
    assert len(recs) == 5
    assert 1 not in recs["product_id"].values

    # Check evaluation metrics run without error
    metrics = evaluate_category_relevance(recommender, df.head(20), top_k=5)
    assert "category_precision@5" in metrics
    assert 0.0 <= metrics["category_precision@5"] <= 1.0
    assert 0.0 <= metrics["catalog_coverage"] <= 1.0


def test_benchmark_evaluation():
    """Test explicit ground-truth evaluation helper."""
    data_file = "data/products.csv"
    df = load_and_preprocess_data(data_file)
    recommender = ContentBasedRecommender().fit(df)

    # Test cases: iPhone 15 Pro (id 1) should recommend Samsung Galaxy S24 Ultra (id 2) or Pixel 8 Pro (id 3)
    benchmark_cases = [
        {
            "seed_id": 1,
            "seed_name": "Apple iPhone 15 Pro",
            "expected_similar_ids": [2, 3, 4],  # Other flagship smartphones
        }
    ]
    results = evaluate_sample_benchmark(recommender, benchmark_cases, top_k=5)
    assert results["benchmark_hit_rate@5"] >= 0.5


def test_interaction_data_loading():
    """Test loading and validating user interactions dataset."""
    inter_path = "data/user_interactions.csv"
    assert os.path.exists(inter_path)
    df_inter = load_interaction_data(inter_path)
    assert not df_inter.empty
    assert "user_id" in df_inter.columns
    assert "product_id" in df_inter.columns
    assert "rating" in df_inter.columns
    assert df_inter["user_id"].nunique() >= 40


def test_collaborative_recommender():
    """Test Item-Item Collaborative Filtering recommendation."""
    df_products = load_and_preprocess_data("data/products.csv")
    df_inter = load_interaction_data("data/user_interactions.csv")

    cf_model = CollaborativeRecommender().fit(df_products, df_inter)
    assert cf_model.item_sim_matrix is not None
    assert cf_model.item_sim_matrix.shape == (len(df_products), len(df_products))

    # Test item recommendation for product_id 1
    recs = cf_model.recommend(product_id=1, top_n=5)
    if not recs.empty:
        assert 1 not in recs["product_id"].values
        assert len(recs) <= 5

    # Test user recommendation for existing user 1
    user_recs = cf_model.recommend_for_user(user_id=1, top_n=5)
    assert not user_recs.empty
    assert len(user_recs) == 5


def test_collaborative_cold_start_handling():
    """Test cold-start handling for unrated items and new users."""
    df_products = load_and_preprocess_data("data/products.csv")
    df_inter = load_interaction_data("data/user_interactions.csv")

    cf_model = CollaborativeRecommender().fit(df_products, df_inter)

    # Product 114 was intentionally left unrated
    assert cf_model.is_cold_item(114) is True
    recs_cold_item = cf_model.recommend(product_id=114, top_n=5)
    assert recs_cold_item.empty  # Collaborative alone cannot recommend for cold item

    # User 999 is a new user with 0 interactions
    assert cf_model.is_cold_user(9999) is True
    recs_cold_user = cf_model.recommend_for_user(user_id=9999, top_n=5)
    assert not recs_cold_user.empty  # Successfully falls back to top-rated
    assert len(recs_cold_user) == 5


def test_hybrid_recommender_and_cold_start_fallback():
    """Test Hybrid Recommender blending and cold-start fallback."""
    df_products = load_and_preprocess_data("data/products.csv")
    df_inter = load_interaction_data("data/user_interactions.csv")

    hybrid_model = HybridRecommender(alpha=0.5).fit(df_products, df_inter)

    # Standard rated item recommendation
    recs = hybrid_model.recommend(product_id=1, top_n=5, alpha=0.5)
    assert len(recs) == 5
    assert 1 not in recs["product_id"].values
    assert bool(recs.iloc[0]["is_cold_start"]) is False

    # Pure content mode via alpha=1.0
    recs_content = hybrid_model.recommend(product_id=1, top_n=5, alpha=1.0)
    assert len(recs_content) == 5

    # Cold item (114) must trigger automatic 100% content fallback
    recs_cold = hybrid_model.recommend(product_id=114, top_n=5)
    assert not recs_cold.empty
    assert len(recs_cold) == 5
    assert 114 not in recs_cold["product_id"].values
    assert bool(recs_cold.iloc[0]["is_cold_start"]) is True
    assert "Cold-Start" in recs_cold.iloc[0]["explanation"]


def test_ranking_metrics_ndcg_precision_recall_mrr():
    """Test ranking evaluation metrics computation."""
    recommended = [1, 2, 3, 4, 5]
    ground_truth = {2, 4, 10}

    prec = compute_precision_at_k(recommended, ground_truth, k=5)
    # Items 2 and 4 match out of 5 -> 2/5 = 0.4
    assert prec == 0.4

    rec = compute_recall_at_k(recommended, ground_truth, k=5)
    # 2 captured out of 3 ground truth -> 2/3 = 0.6667
    assert round(rec, 4) == round(2 / 3, 4)

    ndcg = compute_ndcg_at_k(recommended, ground_truth, k=5)
    assert 0.0 < ndcg <= 1.0

    mrr = compute_mrr_at_k(recommended, ground_truth, k=5)
    # First match is item 2 at index 1 (rank 2) -> 1/2 = 0.5
    assert mrr == 0.5


def test_compare_recommenders_ranking():
    """Test full ranking comparison across models on held-out user interactions."""
    df_products = load_and_preprocess_data("data/products.csv")
    df_inter = load_interaction_data("data/user_interactions.csv")

    comparison_df = compare_recommenders_ranking(
        df_products, df_inter, test_ratio=0.2, top_k=5, alpha=0.5
    )
    assert not comparison_df.empty
    assert len(comparison_df) == 3
    assert "Precision@5" in comparison_df.columns
    assert "NDCG@5" in comparison_df.columns
    assert "MRR@5" in comparison_df.columns

