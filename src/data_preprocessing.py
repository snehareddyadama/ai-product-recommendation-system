"""Data preprocessing and exploratory analysis utilities for the product recommendation system.

This module provides functions to:
- Load product datasets from CSV or SQLite
- Validate dataset integrity and required columns
- Handle missing values, duplicates, and invalid types
- Clean and normalize text attributes
- Create unified content metadata ('soup') for TF-IDF vectorization
- Extract exploratory statistics for dashboard reporting
"""

from typing import Dict, Any, Tuple
import os
import re
import pandas as pd
import numpy as np


REQUIRED_COLUMNS = [
    "product_id",
    "product_name",
    "category",
    "description",
    "price",
    "rating",
]


def clean_text(text: str) -> str:
    """Normalize text by converting to lowercase, removing non-alphanumeric

    characters (except spaces), and collapsing multiple spaces.
    """
    if pd.isna(text):
        return ""
    text = str(text).lower()
    text = re.sub(r"[^\w\s-]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def load_and_preprocess_data(file_path: str) -> pd.DataFrame:
    """Load product dataset from CSV, validate schema, clean fields,

    and build the combined feature representation for recommendation.
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"Dataset file not found at: {file_path}")

    df = pd.read_csv(file_path)

    # 1. Validate required columns
    missing_cols = [col for col in REQUIRED_COLUMNS if col not in df.columns]
    if missing_cols:
        raise ValueError(f"Dataset missing required columns: {missing_cols}")

    # 2. Drop duplicates based on product_id and product_name
    df = df.drop_duplicates(subset=["product_id"]).copy()
    df = df.drop_duplicates(subset=["product_name"]).copy()

    # 3. Clean numeric fields: price and rating
    df["price"] = pd.to_numeric(df["price"], errors="coerce")
    df["rating"] = pd.to_numeric(df["rating"], errors="coerce")

    # Impute missing prices/ratings with reasonable median values
    median_price = df["price"].median() if not df["price"].dropna().empty else 0.0
    median_rating = df["rating"].median() if not df["rating"].dropna().empty else 4.0
    df["price"] = df["price"].fillna(median_price).clip(lower=0.0)
    df["rating"] = df["rating"].fillna(median_rating).clip(lower=0.0, upper=5.0)

    # 4. Clean text fields
    for col in ["product_name", "category", "description"]:
        df[col] = df[col].fillna("").astype(str).str.strip()

    # 5. Build combined content representation ('content_soup')
    # Giving high importance to category and product name by repeating/structuring them
    df["content_soup"] = df.apply(
        lambda row: f"{clean_text(row['category'])} {clean_text(row['product_name'])} {clean_text(row['description'])}",
        axis=1,
    )

    # Reset index for clean positional indexing in cosine similarity matrix
    df = df.reset_index(drop=True)
    return df


def get_dataset_statistics(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute summary statistics for exploratory data analysis (EDA)."""
    return {
        "total_products": len(df),
        "total_categories": df["category"].nunique(),
        "categories_list": sorted(df["category"].unique().tolist()),
        "category_counts": df["category"].value_counts().to_dict(),
        "avg_price": round(float(df["price"].mean()), 2),
        "min_price": round(float(df["price"].min()), 2),
        "max_price": round(float(df["price"].max()), 2),
        "avg_rating": round(float(df["rating"].mean()), 2),
        "min_rating": round(float(df["rating"].min()), 2),
        "max_rating": round(float(df["rating"].max()), 2),
    }


def load_interaction_data(file_path: str = "data/user_interactions.csv") -> pd.DataFrame:
    """Load, validate, and clean user-item interaction log for collaborative filtering."""
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"Interactions file not found at: {file_path}")

    df_inter = pd.read_csv(file_path)
    required_cols = ["user_id", "product_id", "rating"]
    for col in required_cols:
        if col not in df_inter.columns:
            raise ValueError(f"Interaction data missing required column: {col}")

    # Remove duplicates and clean types
    df_inter = df_inter.drop_duplicates(subset=["user_id", "product_id"]).copy()
    df_inter["user_id"] = pd.to_numeric(df_inter["user_id"], errors="coerce").astype(int)
    df_inter["product_id"] = pd.to_numeric(df_inter["product_id"], errors="coerce").astype(int)
    df_inter["rating"] = pd.to_numeric(df_inter["rating"], errors="coerce").astype(float)
    df_inter = df_inter.dropna().reset_index(drop=True)
    return df_inter
