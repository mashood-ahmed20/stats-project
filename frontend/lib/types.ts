/** TypeScript shapes for the JSON payloads returned by the FastAPI backend. */

export interface MethodNote {
  analysis?: string;
  measure?: string;
  variables?: string;
  definition?: string;
  purpose?: string;
}

export interface DatasetInfo {
  name: string;
  kaggle?: string;
  notes?: string;
  rows_used?: number;
  columns_used?: string[];
}

export interface NumericSummary {
  n: number;
  mean: number | null;
  median: number | null;
  std: number | null;
  min: number | null;
  max: number | null;
}

/* ---------- System ---------- */

export interface DatasetFileStatus {
  file: string;
  path: string;
  exists: boolean;
  size_mb: number | null;
  columns_ok: boolean;
  missing_columns: string[];
  error: string | null;
}

export interface DatasetStatusItem {
  key: string;
  label: string;
  kaggle: string;
  used_by: string[];
  ready: boolean;
  files: DatasetFileStatus[];
}

export interface DatasetStatusPayload {
  data_dir: string;
  all_ready: boolean;
  datasets: DatasetStatusItem[];
}

/* ---------- Module 1 ---------- */

export interface BehaviourPayload {
  module: string;
  title: string;
  generated_at: string;
  parameters: { session_gap_minutes: number };
  datasets: DatasetInfo[];
  retailrocket: {
    totals: {
      events: number;
      unique_visitors: number;
      unique_items: number;
      views: number;
      cart_additions: number;
      transaction_events: number;
      distinct_transactions: number;
      date_range: { start: string; end: string };
    };
    event_counts: { event: string; label: string; count: number; share: number }[];
    visitor_funnel: {
      steps: { step: string; visitors: number; share_of_all_visitors: number; share_of_previous_step: number | null }[];
      visitors_with_view: number;
      visitors_with_cart: number;
      visitors_with_transaction: number;
    };
    sessions: {
      definition: string;
      total_sessions: number;
      sessions_with_cart: number;
      sessions_with_transaction: number;
      sessions_with_cart_share: number;
      sessions_with_transaction_share: number;
      events_per_session: NumericSummary;
      events_per_visitor: NumericSummary;
      sessions_per_visitor: NumericSummary;
      cart_additions_per_session: NumericSummary;
      items_per_transaction: NumericSummary;
      size_distribution: { bucket: string; sessions: number; share: number }[];
      visitors_in_correlation: number;
    };
    relationship: {
      variables: string;
      method: string;
      result: { r: number; p_value: number; n: number };
      interpretation: string;
    };
  };
  online_shoppers: {
    rows: number;
    purchase_rate: { successes: number; n: number; rate: number; low: number; high: number };
    visitor_type_rates: {
      visitor_type: string;
      sessions: number;
      purchases: number;
      purchase_rate: number;
      ci_low: number;
      ci_high: number;
    }[];
    chi_square: {
      chi2: number;
      p_value: number;
      dof: number;
      n: number;
      cramers_v: number;
      min_expected_count: number;
      variables: string;
      interpretation: string;
    };
    descriptive: ({ field: string } & NumericSummary)[];
    monthly_sessions: { month: string; sessions: number; purchase_rate: number }[];
  };
  methods: MethodNote[];
  limitations: string[];
}

/* ---------- Module 2 ---------- */

export interface PairRow {
  rank: number;
  product_a_id: number;
  product_a_name: string;
  product_b_id: number;
  product_b_name: string;
  baskets_with_pair: number;
  support: number;
  confidence: number;
  lift: number;
  baskets_with_product_a: number;
  baskets_with_product_b: number;
}

export interface RecommendationsPayload {
  module: string;
  title: string;
  generated_at: string;
  parameters: { max_products: number; min_pair_count: number; min_support: number; top_n: number };
  dataset: {
    name: string;
    kaggle: string;
    orders_in_dataset: number;
    users_in_dataset: number;
    eval_set_orders: Record<string, number>;
    baskets_used: number;
    basket_rows_used: number;
    mean_items_per_basket: number;
  };
  sample: { basket_source: string; products_considered: number; basket_row_coverage: number; note: string };
  pairs_evaluated: number;
  top_pairs: PairRow[];
  pair_interpretation: string;
  methods: MethodNote[];
  limitations: string[];
}

export interface ProductMatch {
  product_id: number;
  product_name: string;
}

export interface RelatedPayload {
  product_id: number;
  product_name: string | null;
  in_sample: boolean;
  message: string;
  related: {
    rank: number;
    product_id: number;
    product_name: string;
    baskets_with_both: number;
    confidence: number;
    lift: number;
    baskets_with_product: number;
  }[];
}

/* ---------- Module 3 ---------- */

export interface CartPayload {
  module: string;
  title: string;
  generated_at: string;
  parameters: { window_hours: number; min_cart_additions: number; top_n: number; session_gap_minutes: number };
  dataset: {
    name: string;
    kaggle: string;
    rows_used: number;
    cart_additions_logged: number;
    transaction_events_logged: number;
    notes: string;
  };
  overall: {
    cart_additions: number;
    visitors_with_cart: number;
    items_carted: number;
    recovered_carts: number;
    abandoned_carts: number;
    abandonment_rate: number;
    recovery_rate: number;
    matching_window_hours: number;
  };
  delay_to_purchase_hours: {
    summary: NumericSummary;
    quantiles: { p50: number | null; p75: number | null; p90: number | null };
    note: string;
  };
  purchases: {
    transaction_events: number;
    purchases_without_cart_in_window: number;
    purchases_with_cart_in_window: number;
    share_without_cart: number;
    note: string;
  };
  cart_intensity: {
    bucket: string;
    visitors: number;
    cart_additions: number;
    recovered_carts: number;
    abandoned_carts: number;
    abandonment_rate: number;
  }[];
  top_abandoned_items: {
    rank: number;
    item_id: number;
    cart_additions: number;
    visitors: number;
    recovered_carts: number;
    abandoned_carts: number;
    abandonment_rate: number;
  }[];
  sessions: {
    definition: string;
    sessions_with_cart: number;
    cart_sessions_with_purchase: number;
    cart_sessions_without_purchase: number;
    session_conversion_rate: number;
    note: string;
  };
  interpretation: string;
  methods: MethodNote[];
  limitations: string[];
}

/* ---------- Module 4 ---------- */

export interface RetentionPayload {
  module: string;
  title: string;
  generated_at: string;
  parameters: { inactivity_days: number; top_n: number };
  dataset: {
    name: string;
    kaggle: string;
    sales_lines_used: number;
    customers: number;
    date_range: { start: string; end: string };
    notes: string;
  };
  summary: {
    customers: number;
    active_customers: number;
    churned_customers: number;
    churn_rate: number;
    churn_ci_low: number;
    churn_ci_high: number;
    repeat_customers: number;
    one_time_customers: number;
    one_time_share: number;
    total_revenue: number;
    median_recency_days: number;
    median_frequency: number;
    median_monetary: number;
  };
  repeat_retention: {
    window_days: number;
    customers: number;
    returned: number;
    retention_rate: number;
    ci_low: number;
    ci_high: number;
    never_returned: number;
  }[];
  cohorts: {
    cohort: string;
    customers: number;
    returned_within_90d: number;
    retention_rate: number;
    ci_low: number;
    ci_high: number;
    mature: boolean;
  }[];
  monthly_activity: {
    month: string;
    label: string;
    active_customers: number;
    new_customers: number;
    returning_customers: number;
  }[];
  rfm_segments: {
    segment: string;
    customers: number;
    share_of_customers: number;
    revenue: number;
    share_of_revenue: number;
    median_recency_days: number;
    median_frequency: number;
    median_monetary: number;
    churn_rate: number;
    action: string;
  }[];
  rfm_score_distribution: {
    rfm_score: number;
    customers: number;
    share_of_customers: number;
    revenue: number;
    share_of_revenue: number;
  }[];
  churn_by_value: {
    quartile: string;
    customers: number;
    churned: number;
    churn_rate: number;
    ci_low: number;
    ci_high: number;
    median_monetary: number;
  }[];
  win_back_list: {
    customer_id: number;
    recency_days: number;
    frequency: number;
    monetary: number;
    segment: string;
  }[];
  interpretation: string;
  methods: MethodNote[];
  limitations: string[];
}

/* ---------- Module 5 ---------- */

export interface IntentionPayload {
  module: string;
  title: string;
  generated_at: string;
  parameters: {
    test_size: number;
    regularization_C: number;
    top_features: number;
    random_state: number;
    excluded_features: Record<string, string>;
  };
  dataset: {
    name: string;
    kaggle: string;
    rows_used: number;
    features_used: number;
    numeric_features: string[];
    categorical_features: string[];
    target: string;
    target_balance: number;
  };
  split: { train_sessions: number; test_sessions: number; train_purchase_rate: number; test_purchase_rate: number };
  model: { algorithm: string; regularization_C: number; solver: string; max_iter: number };
  metrics: {
    roc_auc: number;
    accuracy: number;
    precision: number;
    recall: number;
    f1: number;
    brier_score: number;
    baseline_accuracy: number;
    test_purchase_rate: number;
    threshold: number;
  };
  confusion_matrix: { true_negative: number; false_positive: number; false_negative: number; true_positive: number; note: string };
  cross_validation: { folds: number; scoring: string; auc_mean: number; auc_std: number; note: string };
  roc_curve: { false_positive_rate: number; true_positive_rate: number }[];
  calibration: { points: { predicted: number; observed: number }[]; note: string };
  thresholds: { threshold: number; sessions_targeted: number; share_targeted: number; precision: number; recall: number; f1: number }[];
  top_decile: {
    share_of_sessions: number;
    sessions: number;
    purchase_rate: number;
    lift_vs_base_rate: number;
    share_of_purchases_captured: number;
  };
  coefficients: { rank: number; feature: string; coefficient: number; odds_ratio: number; direction: string; kind: string }[];
  drivers: {
    feature: string;
    variable: string;
    groups: number;
    chi2: number;
    p_value: number;
    dof: number;
    n: number;
    cramers_v: number;
    min_expected_count: number;
  }[];
  profile: { feature: string; buyer_mean: number; non_buyer_mean: number; difference: number; correlation: number | null; p_value: number | null }[];
  sample_predictions: {
    month: string;
    visitor_type: string;
    product_related_pages: number;
    product_related_seconds: number;
    exit_rate: number;
    bounce_rate: number;
    predicted_probability: number;
    actual_purchase: number;
  }[];
  leakage_check: { auc_without_page_values: number; auc_with_page_values: number; note: string };
  interpretation: string;
  methods: MethodNote[];
  limitations: string[];
}


