"""Generate a clearly labelled sample user-item interaction log for testing collaborative

and hybrid filtering.

This is a synthetic benchmark dataset explicitly labelled as sample data for college project
prototyping and algorithm verification. It is not real customer data.
Intentionally leaves product_id 114 and 115 unrated to verify cold-start item fallback.
"""

import pandas as pd
import numpy as np

def generate_sample_interactions(output_path: str = "data/user_interactions.csv"):
    df_products = pd.read_csv("data/products.csv")
    np.random.seed(42)

    interactions = []

    personas = [
        # Users 1-10: Tech & Electronics lovers
        (range(1, 11), ["Electronics"], 8, 14),
        # Users 11-20: Home & Kitchen aficionados
        (range(11, 21), ["Home & Kitchen"], 7, 12),
        # Users 21-30: Fitness & Outdoors athletes
        (range(21, 31), ["Fitness & Outdoors", "Fashion & Apparel"], 8, 14),
        # Users 31-40: Fashion & Personal Care
        (range(31, 41), ["Fashion & Apparel", "Beauty & Personal Care"], 7, 13),
        # Users 41-50: Books, Study & Productivity
        (range(41, 51), ["Books & Stationery", "Electronics"], 8, 12),
    ]

    for user_range, primary_cats, min_reviews, max_reviews in personas:
        primary_products = df_products[df_products["category"].isin(primary_cats)]["product_id"].tolist()
        other_products = df_products[~df_products["category"].isin(primary_cats)]["product_id"].tolist()

        for user_id in user_range:
            num_reviews = np.random.randint(min_reviews, max_reviews + 1)
            num_primary = int(num_reviews * 0.8)
            num_other = num_reviews - num_primary

            chosen_primary = np.random.choice(primary_products, size=min(num_primary, len(primary_products)), replace=False)
            chosen_other = np.random.choice(other_products, size=min(num_other, len(other_products)), replace=False)

            for pid in chosen_primary:
                rating = float(np.random.choice([4.0, 4.5, 5.0, 4.0, 5.0, 3.5]))
                interactions.append({"user_id": user_id, "product_id": int(pid), "rating": rating})

            for pid in chosen_other:
                rating = float(np.random.choice([2.5, 3.0, 3.5, 4.0]))
                interactions.append({"user_id": user_id, "product_id": int(pid), "rating": rating})

    # Leave products 114 and 115 unrated for Cold-Start testing
    interactions = [i for i in interactions if i["product_id"] not in [114, 115]]

    df_inter = pd.DataFrame(interactions).drop_duplicates(subset=["user_id", "product_id"])
    df_inter.to_csv(output_path, index=False)
    print(f"Generated {len(df_inter)} interactions across {df_inter['user_id'].nunique()} users and {df_inter['product_id'].nunique()} products.")
    return df_inter

if __name__ == "__main__":
    generate_sample_interactions()
