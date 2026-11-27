"""
analytics.py — Catalyst V7 Analytics Engine
Handles data cleaning, statistical analysis, correlation, segmentation,
domain KPIs, risk/opportunity scoring.
Matplotlib/seaborn removed to keep Vercel bundle under 250MB.
All charts are rendered client-side via Chart.js.
"""
import os
import numpy as np
import pandas as pd


def clean_dataset(df):
    """
    Clean the dataframe: strip column names, convert currency/percentage
    strings to numeric, and return a cleaned copy.
    """
    df_clean = df.copy()
    df_clean.columns = [c.strip() for c in df_clean.columns]

    for col in df_clean.columns:
        if df_clean[col].dtype == 'object':
            sample = df_clean[col].dropna().head(20).astype(str).str.strip()
            if len(sample) == 0:
                continue
            is_numeric_str = (
                sample.str.match(r'^\s*[\$-]?\d{1,3}(,\d{3})*(\.\d+)?%?\s*$').all() or
                sample.str.match(r'^\s*[\$-]?\d+(\.\d+)?%?\s*$').all()
            )
            if is_numeric_str:
                try:
                    cleaned = (
                        df_clean[col].astype(str)
                        .str.replace('$', '', regex=False)
                        .str.replace(',', '', regex=False)
                        .str.replace('%', '', regex=False)
                        .str.strip()
                    )
                    df_clean[col] = pd.to_numeric(cleaned, errors='coerce')
                except Exception:
                    pass
    return df_clean


def detect_outliers_iqr(series):
    s = series.dropna()
    if len(s) <= 4:
        return pd.Series(False, index=series.index)
    q1, q3 = s.quantile(0.25), s.quantile(0.75)
    iqr = q3 - q1
    return (series < q1 - 1.5 * iqr) | (series > q3 + 1.5 * iqr)


def run_analytics_pipeline(df, filename):
    """
    Full analytics pipeline: clean, score, classify, correlate, segment, KPI, risk/opp.
    Returns a comprehensive telemetry dict.
    """
    df_clean = clean_dataset(df)
    rows, cols = df_clean.shape
    total_cells = rows * cols

    if total_cells == 0:
        return {"error": "Empty dataset"}

    # --- Data Quality ---
    total_nulls = int(df_clean.isnull().sum().sum())
    completeness_pct = float((1.0 - total_nulls / total_cells) * 100)
    duplicate_rows = int(df_clean.duplicated().sum())
    uniqueness_pct = float((1.0 - duplicate_rows / rows) * 100) if rows > 0 else 100.0

    num_cols = df_clean.select_dtypes(include=[np.number]).columns.tolist()
    cat_cols = df_clean.select_dtypes(exclude=[np.number]).columns.tolist()

    outlier_cols = [c for c in num_cols if not any(
        kw in c.lower() for kw in ["id", "code", "postal", "zip", "row", "index", "key"]
    )]
    total_outliers = 0
    for col in outlier_cols:
        total_outliers += int(detect_outliers_iqr(df_clean[col]).sum())

    outlier_ratio = float(total_outliers / total_cells * 100) if total_cells > 0 else 0.0
    quality_score = int(
        completeness_pct * 0.4 + uniqueness_pct * 0.3 +
        (100 - min(outlier_ratio * 10, 50)) * 0.3
    )
    quality_score = max(0, min(100, quality_score))

    # --- Domain Detection ---
    detected_domain = "General Operations"
    domain_confidence = 75
    domain_keywords = {
        "Commercial Sales Performance Analytics": [
            "sales", "revenue", "profit", "discount", "invoice",
            "price", "order", "customer", "transaction", "margin"
        ],
        "Healthcare & Emergency Survival Risk Analysis": [
            "survived", "outcome", "mortality", "patient", "diagnosis",
            "death", "hospital", "clinical", "age", "treatment"
        ],
        "Financial Portfolio & Risk Management": [
            "portfolio", "investment", "asset", "risk", "return",
            "balance", "loan", "interest", "credit", "equity", "cash"
        ],
        "Human Resources & Talent Analytics": [
            "salary", "employee", "attrition", "department", "hiring",
            "tenure", "performance", "job", "recruitment"
        ],
    }
    col_lower = [c.lower() for c in df_clean.columns]
    matches = {
        domain: sum(1 for kw in kws if any(kw in c for c in col_lower))
        for domain, kws in domain_keywords.items()
    }
    best = max(matches, key=matches.get)
    if matches[best] > 0:
        detected_domain = best
        domain_confidence = min(98, int(80 + matches[best] / len(df_clean.columns) * 20))

    # --- Column Profiles ---
    column_profiles = {}
    for col in df_clean.columns:
        ser = df_clean[col]
        cardinality = int(ser.nunique())
        null_count = int(ser.isnull().sum())
        null_pct = float(null_count / rows * 100) if rows > 0 else 0.0

        if cardinality == 2:
            role = "Binary Flag (Yes/No Status)"
        elif any(kw in col.lower() for kw in ["id", "code", "serial", "key", "number"]) or cardinality == rows:
            role = "Unique System Index Identifier"
        elif any(kw in col.lower() for kw in ["date", "time", "year", "timestamp"]):
            role = "Temporal Metric Axis"
        elif col in num_cols:
            if any(kw in col.lower() for kw in ["sales", "revenue", "profit", "charges", "amount", "price", "fare"]):
                role = "Financial Core / Primary Outcome Metric"
            elif any(kw in col.lower() for kw in ["survived", "death", "outcome"]):
                role = "Primary Outcome / Target Variable"
            else:
                role = "Continuous Numerical Feature"
        elif col in cat_cols:
            role = "Categorical Strategic Segment" if cardinality <= 15 else "High-Cardinality Text Attribute"
        else:
            role = "General Attribute Feature"

        column_profiles[col] = {
            "role": role,
            "cardinality": cardinality,
            "missing_pct": round(null_pct, 2),
            "missing_count": null_count,
            "type": str(ser.dtype),
        }

    # --- Statistical Summaries ---
    numerical_stats = {}
    for col in num_cols:
        ser = df_clean[col].dropna()
        if len(ser) > 0:
            numerical_stats[col] = {
                "mean": float(ser.mean()),
                "median": float(ser.median()),
                "std": float(ser.std()) if len(ser) > 1 else 0.0,
                "min": float(ser.min()),
                "max": float(ser.max()),
                "skew": float(ser.skew()) if len(ser) > 2 else 0.0,
            }

    categorical_stats = {}
    for col in cat_cols:
        ser = df_clean[col].dropna()
        if len(ser) > 0:
            top = ser.value_counts().head(5)
            categorical_stats[col] = {
                "top_values": {str(k): int(v) for k, v in top.items()},
                "num_categories": int(ser.nunique()),
            }

    # --- Correlation ---
    correlations = []
    if len(num_cols) > 1:
        corr = df_clean[num_cols].corr(method='pearson')
        for i in range(len(num_cols)):
            for j in range(i + 1, len(num_cols)):
                val = corr.iloc[i, j]
                if not np.isnan(val):
                    correlations.append({
                        "col1": num_cols[i], "col2": num_cols[j],
                        "coefficient": float(val),
                        "strength": "Strong" if abs(val) >= 0.7 else "Moderate" if abs(val) >= 0.4 else "Weak",
                    })
        correlations = sorted(correlations, key=lambda x: abs(x["coefficient"]), reverse=True)[:10]

    # --- Temporal Trends ---
    temporal_trends = {}
    date_col = next(
        (c for c in df_clean.columns if any(kw in c.lower() for kw in ["date", "time", "year", "month"])),
        None
    )
    if date_col:
        try:
            df_temp = df_clean.copy()
            if df_temp[date_col].dtype == 'object':
                df_temp[date_col] = pd.to_datetime(df_temp[date_col], errors='coerce')
            df_temp = df_temp.dropna(subset=[date_col])

            trend_metric = next(
                (c for c in num_cols if any(kw in c.lower() for kw in ["sales", "revenue", "profit", "amount", "price", "value"])),
                num_cols[0] if num_cols else None
            )
            if trend_metric:
                df_temp['YearMonth'] = df_temp[date_col].dt.to_period('M')
                monthly = df_temp.groupby('YearMonth')[trend_metric].mean().reset_index()
                monthly['YearMonth'] = monthly['YearMonth'].astype(str)
                temporal_trends = {
                    "date_column": date_col,
                    "metric_column": trend_metric,
                    "trend_data": monthly.head(12).to_dict(orient='records'),
                }
        except Exception as e:
            print("Trend analysis failed:", e)

    # --- Segmentation ---
    segmentations = {}
    best_cat = next((c for c in cat_cols if 2 < df_clean[c].nunique() <= 12), cat_cols[0] if cat_cols else None)
    best_num = next(
        (c for c in num_cols if any(kw in c.lower() for kw in ["sales", "revenue", "profit", "amount", "value", "survived"])),
        num_cols[0] if num_cols else None
    )
    if best_cat and best_num:
        try:
            grp = (
                df_clean.groupby(best_cat)
                .agg(average=(best_num, 'mean'), total=(best_num, 'sum'), count=(best_num, 'count'))
                .reset_index()
                .sort_values('total', ascending=False)
            )
            segmentations = {
                "category_column": best_cat,
                "metric_column": best_num,
                "segments": grp.head(10).to_dict(orient='records'),
            }
        except Exception as e:
            print("Segmentation failed:", e)

    # --- Domain KPIs / Risks / Opportunities ---
    bi_kpis = {}
    risks_detected = []
    opportunities_detected = []

    if detected_domain == "Commercial Sales Performance Analytics":
        sales_col = next((c for c in num_cols if any(kw in c.lower() for kw in ["sales", "revenue", "turnover"])), None)
        profit_col = next((c for c in num_cols if any(kw in c.lower() for kw in ["profit", "margin", "earnings"])), None)
        total_sales = float(df_clean[sales_col].sum()) if sales_col else 0.0
        total_profit = float(df_clean[profit_col].sum()) if profit_col else 0.0
        margin = (total_profit / total_sales * 100) if total_sales > 0 else 0.0
        bi_kpis = {
            "Total Sales/Revenue": f"${total_sales:,.2f}" if total_sales > 0 else "N/A",
            "Total Profit": f"${total_profit:,.2f}" if total_profit > 0 else "N/A",
            "Operating Margin": f"{margin:.2f}%" if sales_col and profit_col else "N/A",
            "Average Order Value": f"${float(df_clean[sales_col].mean()):,.2f}" if sales_col else "N/A",
        }
        if profit_col and (df_clean[profit_col] < 0).any():
            risks_detected.append({
                "risk": "Negative Profit Transactions",
                "severity": "High",
                "impact": f"Detected {int((df_clean[profit_col] < 0).sum())} transactions with negative profit margins.",
            })
        if sales_col and segmentations.get("segments"):
            top = segmentations["segments"][0]
            opportunities_detected.append({
                "opportunity": f"Scale Top Segment: {top.get(best_cat, 'N/A')}",
                "priority": "High",
                "description": f"This segment drives ${top.get('total', 0):,.2f} in total {best_num}. Invest in targeted campaigns.",
            })

    elif detected_domain == "Healthcare & Emergency Survival Risk Analysis":
        survival_col = next((c for c in num_cols if any(kw in c.lower() for kw in ["survived", "survival", "outcome"])), None)
        age_col = next((c for c in num_cols if "age" in c.lower()), None)
        survival_rate = float(df_clean[survival_col].mean() * 100) if survival_col else 0.0
        avg_age = float(df_clean[age_col].mean()) if age_col else 0.0
        bi_kpis = {
            "Overall Survival/Success Rate": f"{survival_rate:.2f}%" if survival_col else "N/A",
            "Average Patient/Subject Age": f"{avg_age:.1f} Years" if age_col else "N/A",
            "Total Cases Documented": f"{rows:,} Cases",
        }
        if survival_col and survival_rate < 50:
            risks_detected.append({
                "risk": "Elevated Mortality/Failure Rate",
                "severity": "Critical",
                "impact": f"Survival rate of {survival_rate:.2f}% is critically low.",
            })

    else:
        bi_kpis = {
            "Total Records Analysed": f"{rows:,}",
            "Data Dimension": f"{cols} Columns",
            "Cleanliness Ratio": f"{completeness_pct:.1f}% Complete",
        }
        for col in num_cols[:3]:
            bi_kpis[f"Average {col}"] = f"{float(df_clean[col].mean()):,.2f}"

    # General missing data risks
    for col, profile in column_profiles.items():
        if profile["missing_pct"] > 25:
            risks_detected.append({
                "risk": f"Severe Missing Data: '{col}'",
                "severity": "Medium",
                "impact": f"'{col}' is {profile['missing_pct']:.1f}% empty — models using this field will be biased.",
            })

    if not risks_detected:
        risks_detected.append({
            "risk": "Data Siloing & Freshness Risk",
            "severity": "Low",
            "impact": "No automated pipeline feeds this analysis — static snapshot risk.",
        })
    if not opportunities_detected:
        opportunities_detected.append({
            "opportunity": "Automated ETL Ingestion Pipeline",
            "priority": "Medium",
            "description": "Connect a live database (Snowflake, BigQuery) to upgrade from static upload to real-time dashboarding.",
        })

    return {
        "filename": filename,
        "business_context": detected_domain,
        "domain_confidence": domain_confidence,
        "summary": {
            "rows": rows,
            "columns": cols,
            "total_cells": total_cells,
            "quality_score": quality_score,
            "completeness_pct": round(completeness_pct, 2),
            "uniqueness_pct": round(uniqueness_pct, 2),
            "duplicate_rows": duplicate_rows,
            "total_outliers": total_outliers,
            "outlier_ratio": round(outlier_ratio, 2),
        },
        "column_profiles": column_profiles,
        "numerical_stats": numerical_stats,
        "categorical_stats": categorical_stats,
        "correlations": correlations,
        "temporal_trends": temporal_trends,
        "segmentations": segmentations,
        "bi_kpis": bi_kpis,
        "risks": risks_detected,
        "opportunities": opportunities_detected,
    }


def generate_analytical_charts(df, telemetry, output_dir):
    """
    Chart generation is handled client-side by Chart.js.
    This function is a no-op on Vercel to keep bundle size under 250MB.
    Returns empty dict so callers don't need to change.
    """
    return {}
