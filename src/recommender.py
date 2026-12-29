"""Recommendation engine module.

Implements a Content-Based Recommender using Term Frequency-Inverse Document Frequency (TF-IDF)
and Cosine Similarity, with an extensible base class for future Collaborative/Hybrid systems.
"""

from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional
import pandas as pd
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


class BaseRecommender(ABC):
    """Abstract Base Class for Recommenders.

    Ensures that future collaborative filtering, matrix factorization,
    or hybrid recommendation algorithms follow a uniform interface.
    """

    @abstractmethod
    def fit(self, df: pd.DataFrame) -> "BaseRecommender":
        """Fit the recommendation model with product data."""
        pass

    @abstractmethod
    def recommend(
        self,
        product_id: int,
        top_n: int = 5,
        category_filter: Optional[str] = None,
        max_price: Optional[float] = None,
        min_rating: Optional[float] = None,
    ) -> pd.DataFrame:
        """Generate top-N recommendations for a given product."""
        pass


class ContentBasedRecommender(BaseRecommender):
    """Content-based recommender using TF-IDF feature representations and

    pairwise cosine similarity scores.
    """

    def __init__(self, stop_words: str = "english", ngram_range: tuple = (1, 2)):
        self.stop_words = stop_words
        self.ngram_range = ngram_range
        self.vectorizer = TfidfVectorizer(
            stop_words=self.stop_words,
            ngram_range=self.ngram_range,
            token_pattern=r"(?u)\b\w+\b",
        )
        self.df: Optional[pd.DataFrame] = None
        self.tfidf_matrix = None
        self.cosine_sim_matrix = None
        self.id_to_idx: Dict[int, int] = {}
        self.feature_names: List[str] = []

    def fit(self, df: pd.DataFrame) -> "ContentBasedRecommender":
        """Fit the TF-IDF vectorizer on the combined content features and

        compute the cosine similarity matrix.
        """
        if df.empty:
            raise ValueError("Input DataFrame is empty.")

        self.df = df.copy().reset_index(drop=True)

        if "content_soup" not in self.df.columns:
            raise KeyError("DataFrame must contain a 'content_soup' column.")

        # Compute TF-IDF matrix
        self.tfidf_matrix = self.vectorizer.fit_transform(self.df["content_soup"])
        self.feature_names = self.vectorizer.get_feature_names_out().tolist()

        # Compute pairwise Cosine Similarity (Range: [0.0, 1.0])
        self.cosine_sim_matrix = cosine_similarity(self.tfidf_matrix, self.tfidf_matrix)

        # Mapping of product_id to positional DataFrame index for O(1) lookup
        self.id_to_idx = {
            pid: idx for idx, pid in enumerate(self.df["product_id"])
        }

        return self

    def _explain_recommendation(
        self, target_idx: int, rec_idx: int, sim_score: float
    ) -> Dict[str, Any]:
        """Explain the recommendation by identifying common significant TF-IDF keywords

        and category alignment.
        """
        target_vec = self.tfidf_matrix[target_idx].toarray().flatten()
        rec_vec = self.tfidf_matrix[rec_idx].toarray().flatten()

        # Element-wise product shows which words contributed most to similarity
        shared_weights = target_vec * rec_vec
        top_keyword_indices = np.argsort(shared_weights)[::-1]

        shared_keywords = []
        for kw_idx in top_keyword_indices[:4]:
            if shared_weights[kw_idx] > 0:
                shared_keywords.append(self.feature_names[kw_idx])

        target_cat = self.df.iloc[target_idx]["category"]
        rec_cat = self.df.iloc[rec_idx]["category"]
        same_cat = target_cat == rec_cat

        reasons = []
        if same_cat:
            reasons.append(f"Matching category '{target_cat}'")
        if shared_keywords:
            reasons.append(f"Key shared attributes: {', '.join(shared_keywords)}")

        return {
            "similarity_score": round(float(sim_score), 4),
            "similarity_pct": f"{round(float(sim_score) * 100, 1)}%",
            "shared_keywords": shared_keywords,
            "explanation": " • ".join(reasons) if reasons else "High overall lexical and categorical similarity",
        }

    def recommend(
        self,
        product_id: int,
        top_n: int = 5,
        category_filter: Optional[str] = None,
        max_price: Optional[float] = None,
        min_rating: Optional[float] = None,
    ) -> pd.DataFrame:
        """Return the top-N recommended products for a specified product ID.

        Guarantees:
        - The source product is strictly excluded.
        - No duplicate products are returned.
        - Respects category and price filter criteria.
        - Provides explainability metadata.
        """
        if self.df is None or self.cosine_sim_matrix is None:
            raise RuntimeError("Recommender model has not been fitted yet.")

        if product_id not in self.id_to_idx:
            raise ValueError(f"Product ID {product_id} not found in catalog.")

        target_idx = self.id_to_idx[product_id]
        sim_scores = self.cosine_sim_matrix[target_idx]

        # Rank all products by similarity score in descending order
        ranked_indices = np.argsort(sim_scores)[::-1]

        recommended_records = []
        for idx in ranked_indices:
            # Prevent recommending the item to itself
            if idx == target_idx:
                continue

            row = self.df.iloc[idx]
            sim_score = sim_scores[idx]

            # Apply Category Filter if specified
            if category_filter and category_filter != "All":
                if row["category"].lower() != category_filter.lower():
                    continue

            # Apply Price Filter if specified
            if max_price is not None and row["price"] > max_price:
                continue

            # Apply Rating Filter if specified
            if min_rating is not None and row["rating"] < min_rating:
                continue

            explanation_info = self._explain_recommendation(target_idx, idx, sim_score)

            rec_data = {
                "product_id": int(row["product_id"]),
                "product_name": row["product_name"],
                "category": row["category"],
                "price": float(row["price"]),
                "rating": float(row["rating"]),
                "description": row["description"],
                "similarity_score": explanation_info["similarity_score"],
                "similarity_pct": explanation_info["similarity_pct"],
                "shared_keywords": explanation_info["shared_keywords"],
                "explanation": explanation_info["explanation"],
            }
            recommended_records.append(rec_data)

            if len(recommended_records) >= top_n:
                break

        return pd.DataFrame(recommended_records)

    def search_products(self, query: str, top_n: int = 10) -> pd.DataFrame:
        """Free-text search across the catalog using TF-IDF query matching."""
        if not query or not query.strip():
            return pd.DataFrame()

        clean_q = str(query).lower().strip()
        query_vec = self.vectorizer.transform([clean_q])
        scores = cosine_similarity(query_vec, self.tfidf_matrix).flatten()

        top_indices = np.argsort(scores)[::-1][:top_n]
        results = []
        for idx in top_indices:
            if scores[idx] > 0.05:  # Relevance threshold
                row = self.df.iloc[idx]
                results.append({
                    "product_id": int(row["product_id"]),
                    "product_name": row["product_name"],
                    "category": row["category"],
                    "price": float(row["price"]),
                    "rating": float(row["rating"]),
                    "match_score": round(float(scores[idx]), 3),
                })

        return pd.DataFrame(results)


class CollaborativeRecommender(BaseRecommender):
    """Item-Based Collaborative Filtering Recommender using co-ratings across users.

    Constructs a user-item rating matrix and computes pairwise item similarities
    from crowd engagement patterns.
    """

    def __init__(self):
        self.df_products: Optional[pd.DataFrame] = None
        self.df_interactions: Optional[pd.DataFrame] = None
        self.item_sim_matrix: Optional[np.ndarray] = None
        self.product_ids: List[int] = []
        self.pid_to_idx: Dict[int, int] = {}
        self.rated_product_ids: set = set()
        self.user_ids: set = set()
        self.user_item_matrix: Optional[pd.DataFrame] = None

    def fit(self, df_products: pd.DataFrame, df_interactions: Optional[pd.DataFrame] = None) -> "CollaborativeRecommender":
        """Fit collaborative filtering model on user-product interaction logs."""
        if df_products.empty:
            raise ValueError("Products DataFrame is empty.")
        if df_interactions is None or df_interactions.empty:
            raise ValueError("Interactions DataFrame is required for Collaborative Filtering.")

        self.df_products = df_products.copy().reset_index(drop=True)
        self.df_interactions = df_interactions.copy()

        self.product_ids = self.df_products["product_id"].tolist()
        self.pid_to_idx = {pid: idx for idx, pid in enumerate(self.product_ids)}
        self.rated_product_ids = set(self.df_interactions["product_id"].unique())
        self.user_ids = set(self.df_interactions["user_id"].unique())

        # Construct User-Item rating matrix (Rows: Products, Columns: Users)
        pivot = self.df_interactions.pivot_table(
            index="product_id", columns="user_id", values="rating"
        ).fillna(0.0)

        # Reindex to encompass all catalog products (unrated items will have all-zero rows)
        pivot = pivot.reindex(self.product_ids, fill_value=0.0)
        self.user_item_matrix = pivot

        # Compute pairwise item-item cosine similarity on user rating vectors
        matrix_values = pivot.values
        norm = np.linalg.norm(matrix_values, axis=1, keepdims=True)
        norm[norm == 0] = 1.0  # Avoid division by zero for unrated items
        normalized_matrix = matrix_values / norm
        self.item_sim_matrix = np.dot(normalized_matrix, normalized_matrix.T)

        return self

    def is_cold_item(self, product_id: int) -> bool:
        """Check if product has zero user ratings."""
        return product_id not in self.rated_product_ids

    def is_cold_user(self, user_id: int) -> bool:
        """Check if user has zero interaction history."""
        return user_id not in self.user_ids

    def recommend(
        self,
        product_id: int,
        top_n: int = 5,
        category_filter: Optional[str] = None,
        max_price: Optional[float] = None,
        min_rating: Optional[float] = None,
    ) -> pd.DataFrame:
        """Recommend items based on collaborative item-item rating similarity."""
        if self.item_sim_matrix is None:
            raise RuntimeError("CollaborativeRecommender is not fitted yet.")
        if product_id not in self.pid_to_idx:
            raise ValueError(f"Product ID {product_id} not found in catalog.")

        # Check Cold-Start
        if self.is_cold_item(product_id):
            return pd.DataFrame()

        target_idx = self.pid_to_idx[product_id]
        sim_scores = self.item_sim_matrix[target_idx]
        ranked_indices = np.argsort(sim_scores)[::-1]

        recs = []
        for idx in ranked_indices:
            if idx == target_idx:
                continue

            sim_score = sim_scores[idx]
            if sim_score <= 0.0:
                continue

            row = self.df_products.iloc[idx]

            if category_filter and category_filter != "All" and category_filter != "All Categories":
                if row["category"].lower() != category_filter.lower():
                    continue
            if max_price is not None and row["price"] > max_price:
                continue
            if min_rating is not None and row["rating"] < min_rating:
                continue

            recs.append({
                "product_id": int(row["product_id"]),
                "product_name": row["product_name"],
                "category": row["category"],
                "price": float(row["price"]),
                "rating": float(row["rating"]),
                "description": row["description"],
                "similarity_score": round(float(sim_score), 4),
                "similarity_pct": f"{round(float(sim_score) * 100, 1)}%",
                "explanation": "Collaborative Match • Users who rated the base product frequently rated this product similarly",
            })

            if len(recs) >= top_n:
                break

        return pd.DataFrame(recs)

    def recommend_for_user(
        self,
        user_id: int,
        top_n: int = 5,
        category_filter: Optional[str] = None,
        max_price: Optional[float] = None,
        min_rating: Optional[float] = None,
    ) -> pd.DataFrame:
        """Recommend products for a specific user.

        Handles Cold-Start users by falling back to highest-rated catalog items.
        """
        if self.df_products is None or self.df_interactions is None:
            raise RuntimeError("Model is not fitted yet.")

        # Handle Cold-Start User: return highest-rated popular items
        if self.is_cold_user(user_id):
            df_fallback = self.df_products.copy()
            if category_filter and category_filter != "All" and category_filter != "All Categories":
                df_fallback = df_fallback[df_fallback["category"].str.lower() == category_filter.lower()]
            if max_price is not None:
                df_fallback = df_fallback[df_fallback["price"] <= max_price]
            if min_rating is not None:
                df_fallback = df_fallback[df_fallback["rating"] >= min_rating]

            df_sorted = df_fallback.sort_values(by="rating", ascending=False).head(top_n)
            results = []
            for _, r in df_sorted.iterrows():
                results.append({
                    "product_id": int(r["product_id"]),
                    "product_name": r["product_name"],
                    "category": r["category"],
                    "price": float(r["price"]),
                    "rating": float(r["rating"]),
                    "description": r["description"],
                    "similarity_score": 1.0,
                    "similarity_pct": "Top Rated",
                    "explanation": "Cold-Start User Fallback • Top-rated popular product across the catalog",
                })
            return pd.DataFrame(results)

        # Existing User: Predict ratings using item-item collaborative similarity
        user_ratings = self.df_interactions[self.df_interactions["user_id"] == user_id]
        already_rated_ids = set(user_ratings["product_id"].tolist())

        user_vector = np.zeros(len(self.product_ids))
        for _, r in user_ratings.iterrows():
            pid = int(r["product_id"])
            if pid in self.pid_to_idx:
                user_vector[self.pid_to_idx[pid]] = float(r["rating"])

        # Predicted scores: Sim * user_ratings / sum(abs(Sim))
        sim_sums = np.sum(np.abs(self.item_sim_matrix), axis=1)
        sim_sums[sim_sums == 0] = 1.0
        predicted_scores = np.dot(self.item_sim_matrix, user_vector) / sim_sums

        ranked_indices = np.argsort(predicted_scores)[::-1]
        recs = []
        for idx in ranked_indices:
            pid = self.product_ids[idx]
            if pid in already_rated_ids:
                continue

            score = predicted_scores[idx]
            if score <= 0.0:
                continue

            row = self.df_products.iloc[idx]
            if category_filter and category_filter != "All" and category_filter != "All Categories":
                if row["category"].lower() != category_filter.lower():
                    continue
            if max_price is not None and row["price"] > max_price:
                continue
            if min_rating is not None and row["rating"] < min_rating:
                continue

            recs.append({
                "product_id": int(row["product_id"]),
                "product_name": row["product_name"],
                "category": row["category"],
                "price": float(row["price"]),
                "rating": float(row["rating"]),
                "description": row["description"],
                "similarity_score": round(float(score) / 5.0, 4),
                "similarity_pct": f"{min(100.0, round(float(score) / 5.0 * 100, 1))}%",
                "explanation": f"Collaborative Profile Match • Predicted preference score: {round(float(score), 2)}/5.0 based on your past reviews",
            })

            if len(recs) >= top_n:
                break

        return pd.DataFrame(recs)


class HybridRecommender(BaseRecommender):
    """Hybrid Recommender combining Content-Based NLP and Collaborative Filtering.

    Supports configurable weighting (alpha):
      Score = alpha * Score_content + (1 - alpha) * Score_collaborative

    Includes intelligent Cold-Start handling:
      - Automatically detects unrated cold items and falls back 100% to Content-Based filtering.
      - Automatically detects new cold users and falls back to top-rated popular content.
    """

    def __init__(self, alpha: float = 0.5):
        self.alpha = float(alpha)
        self.content_model = ContentBasedRecommender()
        self.collab_model = CollaborativeRecommender()
        self.df_products: Optional[pd.DataFrame] = None
        self.df_interactions: Optional[pd.DataFrame] = None

    def fit(self, df_products: pd.DataFrame, df_interactions: Optional[pd.DataFrame] = None) -> "HybridRecommender":
        """Fit both content and collaborative models."""
        self.df_products = df_products.copy().reset_index(drop=True)
        self.content_model.fit(self.df_products)

        if df_interactions is not None and not df_interactions.empty:
            self.df_interactions = df_interactions.copy()
            self.collab_model.fit(self.df_products, self.df_interactions)

        return self

    def recommend(
        self,
        product_id: int,
        top_n: int = 5,
        alpha: Optional[float] = None,
        category_filter: Optional[str] = None,
        max_price: Optional[float] = None,
        min_rating: Optional[float] = None,
    ) -> pd.DataFrame:
        """Recommend products using weighted hybrid ranking.

        Handles Cold-Start items by detecting zero ratings and falling back 100% to Content-Based.
        """
        if self.df_products is None:
            raise RuntimeError("HybridRecommender is not fitted yet.")

        blend_alpha = self.alpha if alpha is None else float(alpha)
        blend_alpha = min(1.0, max(0.0, blend_alpha))

        if product_id not in self.content_model.id_to_idx:
            raise ValueError(f"Product ID {product_id} not found in catalog.")

        target_idx = self.content_model.id_to_idx[product_id]
        content_sims = self.content_model.cosine_sim_matrix[target_idx]

        is_cold_item = self.collab_model.is_cold_item(product_id) if self.df_interactions is not None else True

        # Cold-Start Item: 100% Content fallback
        if is_cold_item or blend_alpha == 1.0:
            effective_scores = content_sims
            cold_fallback = True
        else:
            cold_fallback = False
            collab_idx = self.collab_model.pid_to_idx[product_id]
            collab_sims = self.collab_model.item_sim_matrix[collab_idx]
            # Normalize collaborative similarity range if needed
            effective_scores = (blend_alpha * content_sims) + ((1.0 - blend_alpha) * collab_sims)

        ranked_indices = np.argsort(effective_scores)[::-1]
        recs = []

        for idx in ranked_indices:
            if idx == target_idx:
                continue

            row = self.df_products.iloc[idx]
            score = effective_scores[idx]
            c_score = content_sims[idx]

            if category_filter and category_filter != "All" and category_filter != "All Categories":
                if row["category"].lower() != category_filter.lower():
                    continue
            if max_price is not None and row["price"] > max_price:
                continue
            if min_rating is not None and row["rating"] < min_rating:
                continue

            explanation_info = self.content_model._explain_recommendation(target_idx, idx, c_score)

            if cold_fallback:
                reasons = [
                    "Cold-Start Item (No customer co-ratings yet)",
                    f"100% Content Fallback ({explanation_info['explanation']})",
                ]
            else:
                collab_score = self.collab_model.item_sim_matrix[target_idx][idx]
                reasons = [
                    f"Hybrid Blend (α={blend_alpha:.1f})",
                    f"Content Match: {round(float(c_score)*100, 1)}%",
                    f"Co-rating Affinity: {round(float(collab_score)*100, 1)}%",
                ]
                if explanation_info["shared_keywords"]:
                    reasons.append(f"Keywords: {', '.join(explanation_info['shared_keywords'][:3])}")

            recs.append({
                "product_id": int(row["product_id"]),
                "product_name": row["product_name"],
                "category": row["category"],
                "price": float(row["price"]),
                "rating": float(row["rating"]),
                "description": row["description"],
                "similarity_score": round(float(score), 4),
                "similarity_pct": f"{min(100.0, round(float(score) * 100, 1))}%",
                "shared_keywords": explanation_info["shared_keywords"],
                "explanation": " • ".join(reasons),
                "is_cold_start": bool(cold_fallback),
            })

            if len(recs) >= top_n:
                break

        return pd.DataFrame(recs)

