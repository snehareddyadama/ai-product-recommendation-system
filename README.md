# 🛍️ AI-Powered Product Recommendation System

[![Python](https://img.shields.io/badge/Python-3.10%2B-blue.svg)](https://www.python.org/)
[![Framework](https://img.shields.io/badge/Streamlit-1.30%2B-FF4B4B.svg)](https://streamlit.io/)
[![Machine Learning](https://img.shields.io/badge/Scikit--Learn-TF--IDF%20%2B%20CF-orange.svg)](https://scikit-learn.org/)
[![Tests](https://img.shields.io/badge/Pytest-14%20passed-brightgreen.svg)](tests/test_recommender.py)

An end-to-end, beginner-friendly e-commerce product recommendation system built with **Python**, **Pandas**, **NumPy**, **Scikit-learn**, **Plotly**, and **Streamlit**. It implements:

- **Content-Based Filtering** using TF-IDF (unigrams + bigrams) and cosine similarity with keyword-level explanations
- **Item-Based Collaborative Filtering** using a user-item rating matrix and item-item cosine similarity
- **Hybrid Recommendation** blending content-based and collaborative scores with configurable weight (`α`)
- **Cold-Start Fallbacks** for unrated items (automatic fallback to content-based) and new users (fallback to top-rated items)
- **Interactive Streamlit UI** with search, category/price/rating filters, sorting, pivot exploration, EDA charts, user personalization view, and offline model comparison

> **Dataset Disclaimer:** Both [`data/products.csv`](data/products.csv) (115 curated sample products) and [`data/user_interactions.csv`](data/user_interactions.csv) (511 synthetic ratings from 50 simulated user personas) are **clearly labelled sample datasets** created for learning, prototyping, and testing. They are **not** real customer interaction data.

---

## 📌 Table of Contents
1. [Directory Structure](#-directory-structure)
2. [Technology Stack](#-technology-stack)
3. [Recommendation Algorithms](#-recommendation-algorithms)
4. [Cold-Start Handling](#-cold-start-handling)
5. [Setup & Launch (Windows PowerShell)](#-setup--launch-windows-powershell)
6. [Running Tests](#-running-tests)
7. [Actual Evaluation Results](#-actual-evaluation-results)
8. [Streamlit UI Views & Screenshots Guide](#-streamlit-ui-views--screenshots-guide)
9. [Limitations & Future Scope](#-limitations--future-scope)
10. [Truthful Resume Bullet Points](#-truthful-resume-bullet-points)

---

## 📁 Directory Structure

```text
├── app.py                        # Multi-view Streamlit web application
├── data/
│   ├── products.csv              # 115 sample products across 6 categories
│   └── user_interactions.csv     # 511 synthetic user-item ratings (50 simulated users)
├── src/
│   ├── __init__.py
│   ├── data_preprocessing.py     # Schema validation, cleaning, imputation, EDA stats
│   ├── generate_interactions.py  # Script that generated data/user_interactions.csv
│   ├── recommender.py            # Content-Based, Collaborative, and Hybrid recommenders
│   └── evaluation.py             # Category relevance, benchmark, Precision/Recall/NDCG/MRR
├── tests/
│   ├── __init__.py
│   └── test_recommender.py       # 14 unit and integration tests (Pytest)
├── requirements.txt              # Project dependencies
├── .gitignore                    # Git ignore rules
└── README.md                     # Project documentation
```

---

## 🛠️ Technology Stack
- **Language:** Python 3.10+ (tested on Python 3.14.5)
- **Data Processing:** Pandas, NumPy
- **Machine Learning / NLP:** Scikit-learn (`TfidfVectorizer`, `cosine_similarity`)
- **Web Interface:** Streamlit
- **Visualizations:** Plotly Express / Graph Objects
- **Testing:** Pytest

---

## 🧠 Recommendation Algorithms

### 1. Content-Based Filtering (`ContentBasedRecommender`)
- Cleans and combines `category`, `product_name`, and `description` into a unified `content_soup`.
- Vectorizes text with `TfidfVectorizer(stop_words="english", ngram_range=(1, 2))`.
- Computes pairwise cosine similarity across all products:
  $$\text{Similarity}(\mathbf{A}, \mathbf{B}) = \frac{\mathbf{A} \cdot \mathbf{B}}{\|\mathbf{A}\| \|\mathbf{B}\|}$$
- Excludes the query product from its own recommendations and avoids duplicates.
- Explains each match by identifying the highest-contributing shared TF-IDF terms via element-wise vector multiplication.

### 2. Item-Based Collaborative Filtering (`CollaborativeRecommender`)
- Builds a user-item rating matrix (`products × users`) from `data/user_interactions.csv`.
- Computes pairwise item-item cosine similarity over rating vectors.
- Supports both:
  - Item-to-item recommendations (`recommend`)
  - Personalized user recommendations (`recommend_for_user`) excluding already-rated items.

### 3. Hybrid Recommender (`HybridRecommender`)
- Combines content similarity and collaborative similarity with a tunable weight $\alpha \in [0, 1]$:
  $$S_{\text{hybrid}}(i, j) = \alpha \cdot S_{\text{content}}(i, j) + (1 - \alpha) \cdot S_{\text{collab}}(i, j)$$
- Controlled interactively via the sidebar slider in Streamlit.

---

## ❄️ Cold-Start Handling

| Scenario | How It Is Detected | Fallback Behavior |
| :--- | :--- | :--- |
| **Cold Item** (e.g., product IDs `114`, `115`) | Zero ratings in `user_interactions.csv` | `CollaborativeRecommender.recommend()` returns an empty DataFrame; `HybridRecommender.recommend()` automatically falls back to **100% Content-Based similarity** and flags `is_cold_start = True`. |
| **Cold User** (e.g., user ID `999`) | Zero interaction history in `user_interactions.csv` | `CollaborativeRecommender.recommend_for_user()` falls back to **top-rated products** respecting active category, price, and rating filters. |

---

## 💻 Setup & Launch (Windows PowerShell)

```powershell
# 1. Verify Python is installed
python --version

# 2. Create a virtual environment
python -m venv venv

# 3. Activate the virtual environment
.\venv\Scripts\Activate.ps1
# (If blocked by PowerShell policy, run first:)
# Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass

# 4. Install dependencies
pip install -r requirements.txt

# 5. Run the test suite
pytest -v

# 6. Launch the Streamlit web app
streamlit run app.py
```

Open **http://localhost:8501** in your browser.

*(Optional) To regenerate the sample interaction dataset:*
```powershell
python src/generate_interactions.py
```

---

## 🧪 Running Tests

Run:
```powershell
pytest -v
```

**Latest verified test result:** `14 passed` (exit code `0`) in `tests/test_recommender.py`, covering:
- Text cleaning and normalization
- CSV schema validation, deduplication, and median imputation
- Dataset summary statistics
- Self-exclusion and duplicate-free recommendations
- Top-N limits, category filter, and max-price filter
- Invalid product ID error handling
- Full catalog recommendation & evaluation checks
- Sample substitute benchmark hit-rate
- Interaction dataset loading & validation
- Item-item collaborative filtering & user recommendations
- Cold-start item and cold-start user handling
- Hybrid blending (`α`) and automatic cold-start fallback
- Exact math checks for `Precision@K`, `Recall@K`, `NDCG@K`, and `MRR@K`
- End-to-end offline ranking comparison across all 3 strategies

---

## 📊 Actual Evaluation Results

All figures below were produced directly by running the evaluation functions in [`src/evaluation.py`](src/evaluation.py) on [`data/products.csv`](data/products.csv) and [`data/user_interactions.csv`](data/user_interactions.csv).

### Dataset Summary
- **Products:** 115 across 6 categories (`Electronics`: 32, `Home & Kitchen`: 25, `Fashion & Apparel`: 20, `Fitness & Outdoors`: 15, `Beauty & Personal Care`: 13, `Books & Stationery`: 10)
- **Price range:** \$6.50 – \$2,399.00 (average: \$369.90)
- **Product rating range:** 4.2 – 4.9 (average: 4.65)
- **Sample user interactions:** 511 ratings across 50 simulated users and 112 products (IDs `114` and `115` intentionally left unrated for cold-start testing)

### Content-Based Relevance (`top_k = 5`, full 115-product catalog)
| Metric | Actual Value |
| :--- | :---: |
| Category Precision@5 | **0.8330 (83.3%)** |
| Category Hit Rate@5 | **0.9913 (99.1%)** |
| Catalog Coverage | **1.0000 (100.0%, 115/115 items)** |

### Content-Based Sample Substitute Benchmark (`top_k = 5`, 4 seed items)
Seed items: *Apple iPhone 15 Pro*, *Sony WH-1000XM5 Wireless Headphones*, *Breville Barista Touch Espresso Machine*, *Nike Air Zoom Pegasus 40 Running Shoes*.

| Metric | Actual Value |
| :--- | :---: |
| Benchmark Precision@5 | **0.5500 (55.0%)** |
| Benchmark Recall@5 | **0.8333 (83.3%)** |
| Benchmark Hit Rate@5 | **1.0000 (100.0%)** |

### Offline Ranking Comparison (80/20 train/test split on `user_interactions.csv`, `α = 0.5`)

**Top-5:**
| Recommendation Strategy | Precision@5 | Recall@5 | NDCG@5 | MRR@5 |
| :--- | :---: | :---: | :---: | :---: |
| Content-Based Baseline | 0.0298 | 0.0851 | 0.0571 | 0.0656 |
| Collaborative Filtering | **0.0298** | **0.0851** | **0.0660** | **0.0876** |
| Hybrid Model (`α = 0.5`) | 0.0170 | 0.0532 | 0.0264 | 0.0220 |

**Top-10:**
| Recommendation Strategy | Precision@10 | Recall@10 | NDCG@10 | MRR@10 |
| :--- | :---: | :---: | :---: | :---: |
| Content-Based Baseline | 0.0298 | 0.1915 | 0.0943 | 0.0821 |
| Collaborative Filtering | **0.0362** | **0.2553** | **0.1233** | **0.1119** |
| Hybrid Model (`α = 0.5`) | 0.0128 | 0.0745 | 0.0345 | 0.0272 |

**Honest Interpretation:**
- In this small, sparse synthetic dataset (each user has ~8–14 total ratings, so only ~2 held-out test items per user), absolute Precision/Recall values are naturally low.
- **Collaborative Filtering** achieved the highest offline ranking metrics (NDCG@5 = `0.0660`, MRR@5 = `0.0876`, NDCG@10 = `0.1233`) because the synthetic user personas rated items by shared category affinities.
- The **un-tuned Hybrid blend (`α = 0.5`)** scored lower than both single models on this specific split because the content and collaborative similarity scores are on different scales and were combined linearly without score normalization or seed-to-user personalization tuning.
- On **cold-start items** (such as SKU `#114` and `#115`), pure Collaborative Filtering returns no recommendations, while the Hybrid model automatically falls back to Content-Based similarity and still produces relevant items.

---

## 🖥️ Streamlit UI Views & Screenshots Guide

When capturing screenshots for GitHub or your portfolio, include:
1. **Storefront & Recommender:** Base product hero card, Top-N recommendation cards with match badges, match explanations, and sidebar filters.
2. **Cold-Start Fallback:** Selecting product `#114` or `#115` with the Hybrid model active to show the `❄️ Cold-Start Fallback` badge.
3. **User Personalization (CF & Hybrid):** A returning persona (e.g., User `#1`) alongside the cold-start user (`User #999`).
4. **Catalog Analytics & EDA:** Plotly donut chart, category price box plot, price vs. rating scatter plot, and rating histogram.
5. **Model Comparison & Evaluation:** Live comparison table and grouped Plotly bar chart.

---

## ⚠️ Limitations & Future Scope

### Limitations
- Uses sample/synthetic product and interaction CSV files rather than real-world e-commerce logs.
- In-memory similarity matrices work well for small catalogs (hundreds of items) but would need optimization or approximate nearest neighbors for large catalogs.
- Content-based TF-IDF relies on lexical word overlap rather than deep semantic understanding.
- The current hybrid blend uses raw cosine similarities without min-max/z-score normalization or hyperparameter tuning of `α`.

### Future Scope
- Replace sample data with a public real-world dataset (e.g., Amazon Product Reviews or RetailRocket).
- Normalize content and collaborative scores before blending, and tune `α` using validation NDCG.
- Add matrix factorization (SVD/ALS) or neural embeddings (Sentence-BERT).
- Persist product catalog and user interactions in SQLite or PostgreSQL.

---

## 📄 Truthful Resume Bullet Points

- **AI-Powered Product Recommendation System | Python, Pandas, Scikit-learn, Streamlit, Plotly, Pytest**
  - Built an end-to-end e-commerce recommendation system combining TF-IDF (unigrams/bigrams) content-based filtering, item-based collaborative filtering, and a configurable hybrid recommender across 115 sample products and 511 synthetic user-item interactions.
  - Implemented data validation, deduplication, median imputation, self-exclusion guarantees, cold-start fallbacks for unrated items and new users, and keyword-based recommendation explanations.
  - Evaluated models using Category Precision@5 (`83.3%`), Category Hit Rate@5 (`99.1%`), Catalog Coverage (`100%`), and offline ranking metrics (`Precision@K`, `Recall@K`, `NDCG@K`, `MRR@K`) on an 80/20 train/test split.
  - Developed an interactive multi-view Streamlit application with search, category/price/rating filters, sorting, Plotly EDA charts, simulated user personalization, and live model comparison.
  - Wrote 14 automated Pytest unit and integration tests covering preprocessing, filtering, cold-start handling, hybrid fallback, and ranking metric correctness.
