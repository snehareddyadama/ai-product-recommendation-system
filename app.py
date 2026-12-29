"""Streamlit Application for AI-Powered Product Recommendation System.

Author: Antigravity
Provides a professional, modern e-commerce storefront and recommendation interface
supporting Content-Based, Item-Item Collaborative, and Hybrid recommendation pipelines.
"""

import os
import streamlit as st
import pandas as pd
import numpy as np
import plotly.express as px
import plotly.graph_objects as go

from src.data_preprocessing import (
    load_and_preprocess_data,
    load_interaction_data,
    get_dataset_statistics,
)
from src.recommender import (
    ContentBasedRecommender,
    CollaborativeRecommender,
    HybridRecommender,
)
from src.evaluation import (
    evaluate_category_relevance,
    evaluate_sample_benchmark,
    compare_recommenders_ranking,
)

# ---------------------------------------------------------
# Page Configuration
# ---------------------------------------------------------
st.set_page_config(
    page_title="Nexus E-Commerce | AI Recommender",
    page_icon="🛍️",
    layout="wide",
    initial_sidebar_state="expanded",
)

# ---------------------------------------------------------
# Custom Modern E-Commerce CSS
# ---------------------------------------------------------
st.markdown(
    """
    <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');

    html, body, [class*="css"] {
        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    .top-banner {
        background: linear-gradient(135deg, #1E293B 0%, #0F172A 100%);
        color: white;
        padding: 24px 30px;
        border-radius: 16px;
        margin-bottom: 24px;
        box-shadow: 0 4px 20px rgba(15, 23, 42, 0.12);
    }
    .top-banner h1 {
        font-size: 2.1rem;
        font-weight: 700;
        margin: 0;
        color: #F8FAFC;
        display: flex;
        align-items: center;
        gap: 12px;
    }
    .top-banner p {
        color: #94A3B8;
        font-size: 0.98rem;
        margin: 8px 0 0 0;
    }

    .hero-card {
        background: #FFFFFF;
        border: 2px solid #3B82F6;
        border-radius: 14px;
        padding: 22px;
        box-shadow: 0 4px 14px rgba(59, 130, 246, 0.08);
        margin-bottom: 24px;
    }
    .hero-label {
        font-size: 0.8rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #3B82F6;
        margin-bottom: 6px;
    }
    .hero-title {
        font-size: 1.4rem;
        font-weight: 700;
        color: #0F172A;
        margin-bottom: 8px;
    }

    .product-grid-card {
        background-color: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 14px;
        padding: 20px;
        margin-bottom: 20px;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
        transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        min-height: 260px;
    }
    .product-grid-card:hover {
        transform: translateY(-4px);
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.08);
        border-color: #93C5FD;
    }
    .card-title {
        font-size: 1.12rem;
        font-weight: 700;
        color: #1E293B;
        line-height: 1.4;
        margin-bottom: 8px;
    }
    .card-description {
        font-size: 0.88rem;
        color: #475569;
        line-height: 1.5;
        margin-bottom: 12px;
        flex-grow: 1;
    }

    .badge-pill {
        display: inline-flex;
        align-items: center;
        padding: 4px 10px;
        border-radius: 9999px;
        font-size: 0.78rem;
        font-weight: 600;
        margin-right: 6px;
        margin-bottom: 8px;
    }
    .badge-match {
        background-color: #DCFCE7;
        color: #15803D;
        border: 1px solid #BBF7D0;
    }
    .badge-dept {
        background-color: #EFF6FF;
        color: #1D4ED8;
        border: 1px solid #DBEAFE;
    }
    .badge-price-tag {
        background-color: #FEF3C7;
        color: #B45309;
        border: 1px solid #FDE68A;
        font-weight: 700;
    }
    .badge-star {
        background-color: #FFFBEB;
        color: #D97706;
        border: 1px solid #FEF3C7;
    }
    .badge-cold {
        background-color: #FEE2E2;
        color: #DC2626;
        border: 1px solid #FECACA;
        font-weight: 700;
    }

    .ai-explanation {
        background-color: #F8FAFC;
        border-left: 3px solid #6366F1;
        padding: 10px 14px;
        border-radius: 6px;
        font-size: 0.82rem;
        color: #334155;
        margin-top: 10px;
        line-height: 1.45;
    }

    .empty-state {
        background-color: #F8FAFC;
        border: 2px dashed #CBD5E1;
        border-radius: 14px;
        padding: 40px 20px;
        text-align: center;
        color: #64748B;
        margin: 20px 0;
    }
    .empty-state h3 {
        color: #1E293B;
        margin-bottom: 8px;
    }
    </style>
    """,
    unsafe_allow_html=True,
)


# ---------------------------------------------------------
# Cached Data and Models Loading
# ---------------------------------------------------------
@st.cache_data(show_spinner=False)
def load_all_data():
    """Load product catalog and user interaction log with caching."""
    products_path = os.path.join(os.path.dirname(__file__), "data", "products.csv")
    interactions_path = os.path.join(os.path.dirname(__file__), "data", "user_interactions.csv")

    df_p = load_and_preprocess_data(products_path)
    df_i = load_interaction_data(interactions_path)
    return df_p, df_i


@st.cache_resource(show_spinner=False)
def get_all_models(df_p: pd.DataFrame, df_i: pd.DataFrame):
    """Instantiate and fit Content-Based, Collaborative, and Hybrid models."""
    content_recommender = ContentBasedRecommender().fit(df_p)
    collab_recommender = CollaborativeRecommender().fit(df_p, df_i)
    hybrid_recommender = HybridRecommender(alpha=0.5).fit(df_p, df_i)
    return content_recommender, collab_recommender, hybrid_recommender


try:
    with st.spinner("Initializing AI Recommendation Engines & Loading Catalog..."):
        df_products, df_interactions = load_all_data()
        content_model, collab_model, hybrid_model = get_all_models(df_products, df_interactions)
        stats = get_dataset_statistics(df_products)
except Exception as e:
    st.error(f"⚠️ Initialization Error: {str(e)}")
    st.stop()


# ---------------------------------------------------------
# Session State Initialization
# ---------------------------------------------------------
if "selected_product_id" not in st.session_state:
    st.session_state.selected_product_id = int(df_products.iloc[0]["product_id"])


# ---------------------------------------------------------
# Top Navigation Banner
# ---------------------------------------------------------
st.markdown(
    """
    <div class="top-banner">
        <h1>🛍️ Nexus Store • Multi-Strategy AI Recommender</h1>
        <p>Enterprise recommendation platform featuring Content-Based NLP, Item-Item Collaborative Filtering, and Hybrid Weighted Ensembles with Cold-Start Resilience.</p>
    </div>
    """,
    unsafe_allow_html=True,
)


# ---------------------------------------------------------
# Sidebar: Controls & Navigation
# ---------------------------------------------------------
st.sidebar.markdown("### 🧭 Store Navigation")
app_view = st.sidebar.radio(
    "Select View:",
    [
        "🛍️ Storefront & Recommender",
        "👤 User Personalization (CF & Hybrid)",
        "📊 Catalog Analytics & EDA",
        "🎯 Model Comparison & Evaluation",
        "📖 Algorithm & Documentation",
    ],
    index=0,
)

st.sidebar.markdown("---")
st.sidebar.markdown("### ⚙️ Recommendation Strategy")

model_choice = st.sidebar.selectbox(
    "Active Algorithm Engine:",
    [
        "🤖 Hybrid Model (Content + Collaborative)",
        "📄 Content-Based Only (TF-IDF NLP)",
        "👥 Collaborative Filtering Only (Co-Ratings)",
    ],
    index=0,
)

# Hybrid Weight Alpha Slider (if hybrid selected)
if "Hybrid" in model_choice:
    hybrid_alpha = st.sidebar.slider(
        "Hybrid Weight (α - Content vs Collaborative):",
        min_value=0.0,
        max_value=1.0,
        value=0.5,
        step=0.05,
        help="α = 1.0 is 100% Content-Based; α = 0.0 is 100% Collaborative Filtering.",
    )
else:
    hybrid_alpha = 0.5

st.sidebar.markdown("---")
st.sidebar.markdown("### 🎛️ Dynamic Product Filters")

category_options = ["All Categories"] + [
    f"{cat} ({count})" for cat, count in stats["category_counts"].items()
]
raw_categories = ["All Categories"] + list(stats["category_counts"].keys())

chosen_cat_index = st.sidebar.selectbox(
    "Filter Catalog by Category:",
    range(len(category_options)),
    format_func=lambda i: category_options[i],
)
active_category = raw_categories[chosen_cat_index]

top_n = st.sidebar.slider(
    "Number of Recommendations (Top-N):",
    min_value=3,
    max_value=12,
    value=6,
    step=1,
)

min_catalog_price = float(stats["min_price"])
max_catalog_price = float(stats["max_price"])

price_range = st.sidebar.slider(
    "Price Range ($):",
    min_value=0.0,
    max_value=max_catalog_price,
    value=(0.0, max_catalog_price),
    step=10.0,
)

min_rating = st.sidebar.slider(
    "Minimum Rating (★):",
    min_value=1.0,
    max_value=5.0,
    value=3.5,
    step=0.1,
)

sort_by = st.sidebar.selectbox(
    "Sort Recommendations By:",
    [
        "Highest Match (AI Similarity)",
        "Price: Low to High",
        "Price: High to Low",
        "Highest Rating",
    ],
)

if st.sidebar.button("🔄 Reset All Filters", use_container_width=True):
    st.session_state.selected_product_id = int(df_products.iloc[0]["product_id"])
    st.rerun()

st.sidebar.markdown("---")
st.sidebar.caption("⚡ Powered by Scikit-learn TF-IDF, Sparse CF, & Streamlit")


# =========================================================
# View 1: Storefront & Recommender (Item-Centric)
# =========================================================
if app_view == "🛍️ Storefront & Recommender":
    search_col, select_col = st.columns([1, 2])

    with search_col:
        search_query = st.text_input(
            "🔍 Search Catalog by Keyword:",
            placeholder="e.g., noise cancelling, espresso, running...",
        ).strip()

    with select_col:
        if search_query:
            with st.spinner("Searching catalog..."):
                search_df = content_model.search_products(search_query, top_n=25)
            if not search_df.empty:
                candidate_ids = search_df["product_id"].tolist()
                eligible_df = df_products[df_products["product_id"].isin(candidate_ids)]
                st.caption(f"Found {len(eligible_df)} items matching '{search_query}'.")
            else:
                st.info(f"No products matched '{search_query}'. Showing all products.")
                eligible_df = df_products
        else:
            if active_category != "All Categories":
                eligible_df = df_products[df_products["category"] == active_category]
            else:
                eligible_df = df_products

        if eligible_df.empty:
            eligible_df = df_products

        product_display_map = {
            f"#{row['product_id']} • {row['product_name']} (${row['price']:.2f})": int(row["product_id"])
            for _, row in eligible_df.iterrows()
        }

        current_id = st.session_state.selected_product_id
        if current_id not in eligible_df["product_id"].values:
            current_id = int(eligible_df.iloc[0]["product_id"])
            st.session_state.selected_product_id = current_id

        curr_display = [k for k, v in product_display_map.items() if v == current_id]
        default_idx = list(product_display_map.keys()).index(curr_display[0]) if curr_display else 0

        chosen_display = st.selectbox(
            "Select Base Product for Recommendations:",
            list(product_display_map.keys()),
            index=default_idx,
        )
        st.session_state.selected_product_id = product_display_map[chosen_display]

    selected_row = df_products[
        df_products["product_id"] == st.session_state.selected_product_id
    ].iloc[0]

    # Check if item is Cold-Start
    is_item_cold = collab_model.is_cold_item(int(selected_row["product_id"]))

    st.markdown(
        f"""
        <div class="hero-card">
            <div class="hero-label">Base Product Inspected</div>
            <div class="hero-title">{selected_row['product_name']}</div>
            <div style="margin-bottom: 12px;">
                <span class="badge-pill badge-dept">📂 {selected_row['category']}</span>
                <span class="badge-pill badge-price-tag">💰 ${selected_row['price']:.2f}</span>
                <span class="badge-pill badge-star">⭐ {selected_row['rating']:.1f} / 5.0</span>
                <span class="badge-pill" style="background:#F1F5F9; color:#475569;">SKU #{selected_row['product_id']}</span>
                {"<span class='badge-pill badge-cold'>❄️ Cold-Start Item (0 User Ratings)</span>" if is_item_cold else "<span class='badge-pill badge-match'>✓ Rated by Customers</span>"}
            </div>
            <p style="color:#334155; font-size:0.95rem; margin:0; line-height:1.5;">
                {selected_row['description']}
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    st.markdown(f"### 🎯 Recommended Products For You (Top {top_n})")

    # Generate Recommendations based on selected engine
    with st.spinner("Computing recommendations across model pipeline..."):
        try:
            category_filter_val = None if active_category == "All Categories" else active_category
            pid = int(selected_row["product_id"])

            if "Content-Based" in model_choice:
                recs = content_model.recommend(
                    product_id=pid,
                    top_n=top_n * 2,
                    category_filter=category_filter_val,
                    max_price=price_range[1],
                    min_rating=min_rating,
                )
            elif "Collaborative" in model_choice:
                recs = collab_model.recommend(
                    product_id=pid,
                    top_n=top_n * 2,
                    category_filter=category_filter_val,
                    max_price=price_range[1],
                    min_rating=min_rating,
                )
            else:  # Hybrid
                recs = hybrid_model.recommend(
                    product_id=pid,
                    top_n=top_n * 2,
                    alpha=hybrid_alpha,
                    category_filter=category_filter_val,
                    max_price=price_range[1],
                    min_rating=min_rating,
                )

            if not recs.empty:
                recs = recs[recs["price"] >= price_range[0]]

            if not recs.empty:
                if sort_by == "Price: Low to High":
                    recs = recs.sort_values(by="price", ascending=True)
                elif sort_by == "Price: High to Low":
                    recs = recs.sort_values(by="price", ascending=False)
                elif sort_by == "Highest Rating":
                    recs = recs.sort_values(by="rating", ascending=False)
                else:
                    recs = recs.sort_values(by="similarity_score", ascending=False)

                recs = recs.head(top_n)

        except Exception as e:
            st.error(f"Recommendation generation error: {str(e)}")
            recs = pd.DataFrame()

    if recs.empty:
        st.markdown(
            """
            <div class="empty-state">
                <h3>🔍 No matching recommendations found</h3>
                <p>No products met your filter criteria or collaborative ratings are not available for this item.<br>Switch to the Hybrid or Content-Based engine to enable automatic fallback.</p>
            </div>
            """,
            unsafe_allow_html=True,
        )
    else:
        cols_per_row = 3
        rows = [recs.iloc[i : i + cols_per_row] for i in range(0, len(recs), cols_per_row)]

        for row_df in rows:
            grid_cols = st.columns(cols_per_row)
            for idx, (_, rec) in enumerate(row_df.iterrows()):
                with grid_cols[idx]:
                    cold_indicator = ""
                    if rec.get("is_cold_start", False):
                        cold_indicator = "<span class='badge-pill badge-cold'>❄️ Cold-Start Fallback</span>"

                    st.markdown(
                        f"""
                        <div class="product-grid-card">
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                    <span class="badge-pill badge-match">⚡ {rec['similarity_pct']} Match</span>
                                    <span class="badge-pill badge-price-tag">${rec['price']:.2f}</span>
                                </div>
                                <div class="card-title">{rec['product_name']}</div>
                                <div>
                                    <span class="badge-pill badge-dept">📂 {rec['category']}</span>
                                    <span class="badge-pill badge-star">⭐ {rec['rating']:.1f}</span>
                                    {cold_indicator}
                                </div>
                                <div class="card-description">{rec['description']}</div>
                            </div>
                            <div class="ai-explanation">
                                <strong>💡 Recommendation Logic:</strong> {rec['explanation']}
                            </div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
                    if st.button(
                        f"👉 Explore Similar to This",
                        key=f"pivot_btn_{rec['product_id']}",
                        use_container_width=True,
                    ):
                        st.session_state.selected_product_id = int(rec["product_id"])
                        st.rerun()


# =========================================================
# View 2: User Personalization
# =========================================================
elif app_view == "👤 User Personalization (CF & Hybrid)":
    st.markdown("## 👤 User Personalization & Profile Recommendations")
    st.markdown("Demonstrating personalized recommendations predicted from customer interaction histories and Cold-Start user fallbacks.")

    user_options = [
        "User #1 (Tech Enthusiast - High Electronics Engagement)",
        "User #12 (Barista & Gourmet - Home & Kitchen Focus)",
        "User #25 (Outdoor Athlete - Fitness & Apparel Focus)",
        "User #33 (Fashion Shopper - Apparel & Style Focus)",
        "User #44 (Bibliophile - Books & Desk Focus)",
        "User #999 (Brand New Customer - Cold-Start User Demo)",
    ]
    user_map = {
        user_options[0]: 1,
        user_options[1]: 12,
        user_options[2]: 25,
        user_options[3]: 33,
        user_options[4]: 44,
        user_options[5]: 999,
    }

    selected_persona = st.selectbox("Select Simulated Customer Profile:", user_options)
    sim_uid = user_map[selected_persona]

    # Show User's Past Review History
    user_history = df_interactions[df_interactions["user_id"] == sim_uid]
    if user_history.empty:
        st.info("❄️ **Cold-Start User Detected:** This customer has 0 purchase/review history. The system automatically switches to popularity and high-rating fallbacks.")
    else:
        st.markdown("#### 📜 Customer Interaction & Review History")
        history_merged = user_history.merge(df_products, on="product_id")
        st.dataframe(
            history_merged[["product_id", "product_name", "category", "price", "rating_x"]].rename(
                columns={"rating_x": "User Rating Given"}
            ),
            use_container_width=True,
            hide_index=True,
        )

    st.markdown(f"#### 🎁 Personalized Recommendations for {selected_persona.split('(')[0].strip()}")

    with st.spinner("Predicting user preferences via Item-Item Collaborative Filtering..."):
        user_recs = collab_model.recommend_for_user(
            user_id=sim_uid,
            top_n=top_n,
            category_filter=None if active_category == "All Categories" else active_category,
            max_price=price_range[1],
            min_rating=min_rating,
        )

    if user_recs.empty:
        st.warning("No recommendations met the current filter criteria.")
    else:
        u_cols = st.columns(3)
        for idx, (_, rec) in enumerate(user_recs.iterrows()):
            with u_cols[idx % 3]:
                st.markdown(
                    f"""
                    <div class="product-grid-card">
                        <div>
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <span class="badge-pill badge-match">⚡ {rec['similarity_pct']}</span>
                                <span class="badge-pill badge-price-tag">${rec['price']:.2f}</span>
                            </div>
                            <div class="card-title">{rec['product_name']}</div>
                            <div>
                                <span class="badge-pill badge-dept">📂 {rec['category']}</span>
                                <span class="badge-pill badge-star">⭐ {rec['rating']:.1f}</span>
                            </div>
                            <div class="card-description">{rec['description']}</div>
                        </div>
                        <div class="ai-explanation">
                            <strong>💡 Profile Match:</strong> {rec['explanation']}
                        </div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )


# =========================================================
# View 3: Catalog Analytics & EDA
# =========================================================
elif app_view == "📊 Catalog Analytics & EDA":
    st.markdown("## 📊 Product Catalog Analytics & Exploratory Data Analysis")
    st.markdown("Comprehensive insights into inventory distribution, category pricing, and customer ratings.")

    k1, k2, k3, k4 = st.columns(4)
    with k1:
        st.metric("Total Catalog Inventory", f"{stats['total_products']} items")
    with k2:
        st.metric("Customer Interaction Records", f"{len(df_interactions)} reviews")
    with k3:
        st.metric("Average Price", f"${stats['avg_price']:.2f}")
    with k4:
        st.metric("Average Rating", f"★ {stats['avg_rating']:.2f} / 5.0")

    st.markdown("---")

    col_c1, col_c2 = st.columns(2)
    with col_c1:
        cat_df = pd.DataFrame(
            list(stats["category_counts"].items()), columns=["Category", "Product Count"]
        )
        fig_donut = px.pie(
            cat_df,
            names="Category",
            values="Product Count",
            title="Catalog Composition by Category",
            hole=0.45,
            color_discrete_sequence=px.colors.qualitative.Safe,
        )
        fig_donut.update_traces(textposition="inside", textinfo="percent+label")
        fig_donut.update_layout(showlegend=False, margin=dict(t=40, b=20, l=20, r=20))
        st.plotly_chart(fig_donut, use_container_width=True)

    with col_c2:
        fig_box = px.box(
            df_products,
            x="category",
            y="price",
            color="category",
            title="Price Distribution Across Categories ($)",
            color_discrete_sequence=px.colors.qualitative.Safe,
        )
        fig_box.update_layout(
            showlegend=False,
            xaxis_title="",
            yaxis_title="Price ($)",
            margin=dict(t=40, b=20, l=20, r=20),
        )
        st.plotly_chart(fig_box, use_container_width=True)

    col_c3, col_c4 = st.columns(2)
    with col_c3:
        fig_scatter = px.scatter(
            df_products,
            x="price",
            y="rating",
            color="category",
            hover_name="product_name",
            size="rating",
            title="Product Price vs. Customer Rating Correlation",
            color_discrete_sequence=px.colors.qualitative.Bold,
        )
        fig_scatter.update_layout(
            xaxis_title="Price ($)",
            yaxis_title="Rating (1 - 5)",
            margin=dict(t=40, b=20, l=20, r=20),
        )
        st.plotly_chart(fig_scatter, use_container_width=True)

    with col_c4:
        fig_hist = px.histogram(
            df_products,
            x="rating",
            nbins=12,
            title="Customer Rating Spread",
            color_discrete_sequence=["#3B82F6"],
        )
        fig_hist.update_layout(
            xaxis_title="Rating (Stars)",
            yaxis_title="Number of Products",
            margin=dict(t=40, b=20, l=20, r=20),
        )
        st.plotly_chart(fig_hist, use_container_width=True)

    st.markdown("### 📋 Interactive Product Catalog Table")
    st.dataframe(
        df_products[["product_id", "product_name", "category", "price", "rating", "description"]],
        use_container_width=True,
        hide_index=True,
    )


# =========================================================
# View 4: Model Comparison & Evaluation
# =========================================================
elif app_view == "🎯 Model Comparison & Evaluation":
    st.markdown("## 🎯 Algorithmic Model Comparison & Ranking Benchmarks")
    st.markdown(
        "Scientific offline evaluation comparing **Content-Based Baseline**, **Collaborative Filtering**, and **Hybrid Recommender** on held-out user interactions without data fabrication."
    )

    with st.spinner("Computing offline ranking metrics (Precision@K, Recall@K, NDCG@K, MRR@K)..."):
        comparison_results = compare_recommenders_ranking(
            df_products=df_products,
            df_interactions=df_interactions,
            test_ratio=0.2,
            top_k=top_n,
            alpha=hybrid_alpha,
        )

    st.markdown(f"### 📊 Offline Ranking Metrics Summary (Top-K = {top_n})")
    st.dataframe(comparison_results, use_container_width=True, hide_index=True)

    # Plotly comparison bar chart for NDCG and Precision
    fig_comp = px.bar(
        comparison_results,
        x="Recommendation Strategy",
        y=[f"Precision@{top_n}", f"Recall@{top_n}", f"NDCG@{top_n}"],
        barmode="group",
        title=f"Model Performance Comparison (Top-{top_n})",
        color_discrete_sequence=["#3B82F6", "#10B981", "#8B5CF6"],
    )
    fig_comp.update_layout(yaxis_title="Metric Score (0.0 to 1.0)", xaxis_title="")
    st.plotly_chart(fig_comp, use_container_width=True)

    st.markdown("---")
    st.markdown("### 🔬 Metric Definitions & Interpretations")
    st.markdown(
        f"""
        - **Precision@{top_n}:** Fraction of the top-{top_n} recommended items that the user liked in their held-out test reviews.
        - **Recall@{top_n}:** Proportion of the user's total test positive items that were successfully retrieved in the top-{top_n}.
        - **NDCG@{top_n} (Normalized Discounted Cumulative Gain):** Rewards relevant recommendations placed higher in the ranked list.
        - **MRR@{top_n} (Mean Reciprocal Rank):** Position reciprocal ($1 / \\text{{rank}}$) of the first relevant recommendation encountered.
        - **Cold-Start Resilience:**
          - **Collaborative Filtering Alone:** Cannot produce recommendations for newly introduced items (0 ratings).
          - **Content-Based:** High precision on text attributes, but misses cross-category latent crowd co-purchases.
          - **Hybrid Engine:** Combines the strengths of both—exploiting crowd wisdom when available, while providing seamless 100% fallback to content similarity for cold items.
        """
    )


# =========================================================
# View 5: Algorithm & Documentation
# =========================================================
elif app_view == "📖 Algorithm & Documentation":
    st.markdown("## 📖 Machine Learning Architecture & Technical Documentation")
    st.markdown(
        """
        ### 1. Multi-Strategy Recommendation Architecture

        ```
                        [ Product Catalog ]          [ User Interactions ]
                                │                              │
                     ┌──────────┴──────────┐        ┌──────────┴──────────┐
                     ▼                     ▼        ▼                     ▼
              [ TF-IDF Vectors ]     [ Metadata ] [ User-Item Matrix ] [ User Profiles ]
                     │                     │        │                     │
                     ▼                     │        ▼                     │
             [ Content-Based ]             │   [ Collaborative ]          │
                     │                     │        │                     │
                     └─────────────┬───────┴────────┴─────────────────────┘
                                   │
                         [ Hybrid Blending Engine ]
                          S_hybrid = α*S_c + (1-α)*S_cf
                                   │
                         [ Cold-Start Guardrails ]
                         • Item Cold?  → 100% Content Fallback
                         • User Cold?  → Top-Rated Catalog Fallback
                                   │
                                   ▼
                       [ Final Ranked Output Cards ]
        ```

        ---

        ### 2. Mathematical Formulations

        #### A. Content-Based TF-IDF & Cosine Similarity
        $$\\text{TF-IDF}(t, d, D) = \\text{TF}(t, d) \\times \\left(\\log\\frac{1 + |D|}{1 + |\\{d \\in D : t \\in d\\}|} + 1\\right)$$
        $$S_{\\text{content}}(\\mathbf{A}, \\mathbf{B}) = \\frac{\\mathbf{A} \\cdot \\mathbf{B}}{\\|\\mathbf{A}\\| \\|\\mathbf{B}\\|}$$

        #### B. Item-Based Collaborative Filtering (Co-Rating Cosine)
        Let $\\mathbf{r}_i \\in \\mathbb{R}^M$ denote the rating vector of item $i$ across all $M$ users:
        $$S_{\\text{collab}}(i, j) = \\frac{\\mathbf{r}_i \\cdot \\mathbf{r}_j}{\\|\\mathbf{r}_i\\| \\|\\mathbf{r}_j\\|}$$

        #### C. Hybrid Linear Score Combination
        $$S_{\\text{hybrid}}(i, j) = \\alpha \\cdot S_{\\text{content}}(i, j) + (1 - \\alpha) \\cdot S_{\\text{collab}}(i, j)$$
        Where:
        - If item $i$ is unrated (Cold Start), the engine dynamically overrides $\\alpha = 1.0$.

        ---

        ### 3. Ranking Evaluation Metrics (NDCG, Precision, Recall, MRR)
        $$\\text{DCG}@K = \\sum_{i=1}^K \\frac{2^{\\text{rel}_i} - 1}{\\log_2(i + 1)}, \\quad \\text{NDCG}@K = \\frac{\\text{DCG}@K}{\\text{IDCG}@K}$$
        $$\\text{MRR}@K = \\frac{1}{|U|} \\sum_{u \\in U} \\frac{1}{\\text{rank}_u}$$
        """
    )
