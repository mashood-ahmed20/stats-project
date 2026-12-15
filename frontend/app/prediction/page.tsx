"use client";

import { useState } from "react";
import { useAnalysis } from "@/lib/useAnalysis";
import type { IntentionPayload } from "@/lib/types";
import { CalibrationChart, MultiLine, RocChart, SignedBar } from "@/components/charts";
import {
  Badge,
  DataTable,
  ErrorNotice,
  Footnote,
  Insight,
  Limitations,
  LoadingState,
  MethodList,
  MetricCard,
  NumberField,
  PageIntro,
  RunBar,
  Section,
  SelectField,
} from "@/components/ui";
import { formatCompact, formatDecimal, formatNumber, formatPercent, formatPValue } from "@/lib/format";

const TEST_SIZE_OPTIONS = [
  { value: "0.1", label: "10% held out" },
  { value: "0.2", label: "20% held out (default)" },
  { value: "0.3", label: "30% held out" },
  { value: "0.4", label: "40% held out" },
];

export default function PredictionPage() {
  const [testSize, setTestSize] = useState("0.2");
  const [regularization, setRegularization] = useState(1);
  const [topFeatures, setTopFeatures] = useState(12);

  const { data, loading, error, run, ranAt } = useAnalysis<IntentionPayload>("/api/analysis/purchase-intention", {
    test_size: Number(testSize),
    regularization,
    top_features: topFeatures,
  });

  return (
    <>
      <PageIntro
        eyebrow="Module 05"
        title="Purchase intention prediction"
        description="A logistic regression that scores each browsing session with the probability that it ends in a purchase, trained only on signals known while the visitor is still browsing. PageValues is deliberately excluded because the analytics tool records it after the fact — including it would leak the answer."
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="indigo">Online Shoppers Purchasing Intention</Badge>
          <Badge tone="slate">Logistic regression · ROC AUC · calibration · threshold trade-offs</Badge>
        </div>
      </PageIntro>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <RunBar
          loading={loading}
          onRun={() => void run()}
          ranAt={ranAt}
          note="Lower regularisation (smaller C) shrinks coefficients towards zero; a different split size changes how many sessions are held out for testing."
        >
          <SelectField label="Test split" value={testSize} onChange={setTestSize} options={TEST_SIZE_OPTIONS} />
          <NumberField
            label="Regularisation (C)"
            value={regularization}
            min={0.01}
            max={10}
            step={0.1}
            onChange={setRegularization}
            hint="Inverse L2 strength"
          />
          <NumberField
            label="Features ranked"
            value={topFeatures}
            min={5}
            max={20}
            onChange={setTopFeatures}
            hint="In coefficients & drivers"
          />
        </RunBar>

        {loading ? <LoadingState message="Fitting the logistic regression and scoring held-out sessions…" /> : null}
        {error ? <ErrorNotice message={error} onRetry={() => void run()} /> : null}
        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="ROC AUC"
                value={formatDecimal(data.metrics.roc_auc, 3)}
                tone={data.metrics.roc_auc >= 0.7 ? "good" : "default"}
                hint={`5-fold CV ${formatDecimal(data.cross_validation.auc_mean, 3)} ± ${formatDecimal(data.cross_validation.auc_std, 3)}`}
              />
              <MetricCard
                label="Accuracy vs baseline"
                value={formatPercent(data.metrics.accuracy)}
                hint={`Always predicting “no purchase” gets ${formatPercent(data.metrics.baseline_accuracy)}`}
              />
              <MetricCard
                label="Precision / recall @ 0.5"
                value={`${formatPercent(data.metrics.precision)} / ${formatPercent(data.metrics.recall)}`}
                hint={`F1 ${formatDecimal(data.metrics.f1, 3)} · Brier ${formatDecimal(data.metrics.brier_score, 3)}`}
              />
              <MetricCard
                label="Top-decile lift"
                value={`${formatDecimal(data.top_decile.lift_vs_base_rate, 2)}×`}
                hint={`Top ${formatPercent(data.top_decile.share_of_sessions, 0)} of sessions hold ${formatPercent(data.top_decile.share_of_purchases_captured)} of purchases`}
              />
            </div>

            <Section
              title="Discrimination & calibration"
              subtitle="The ROC curve shows how well predicted scores separate buyers from non-buyers at every cut-off. The calibration plot checks whether a predicted 30% really corresponds to roughly 30% observed purchases."
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">ROC curve</p>
                  <RocChart points={data.roc_curve} height={300} />
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Calibration (predicted vs observed)</p>
                  <CalibrationChart points={data.calibration.points} height={300} />
                </div>
              </div>
              <div className="mt-4">
                <Footnote>{data.calibration.note}</Footnote>
              </div>
            </Section>
            <Section
              title="Confusion matrix & cross-validation"
              subtitle={data.confusion_matrix.note}
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">True negatives</p>
                    <p className="mt-1 text-2xl font-semibold text-emerald-700">{formatNumber(data.confusion_matrix.true_negative)}</p>
                    <p className="mt-1 text-xs text-emerald-700/80">Non-buyers correctly left alone</p>
                  </div>
                  <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">False positives</p>
                    <p className="mt-1 text-2xl font-semibold text-amber-700">{formatNumber(data.confusion_matrix.false_positive)}</p>
                    <p className="mt-1 text-xs text-amber-700/80">Non-buyers flagged as likely</p>
                  </div>
                  <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-500">False negatives</p>
                    <p className="mt-1 text-2xl font-semibold text-rose-700">{formatNumber(data.confusion_matrix.false_negative)}</p>
                    <p className="mt-1 text-xs text-rose-600/80">Buyers the model missed</p>
                  </div>
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">True positives</p>
                    <p className="mt-1 text-2xl font-semibold text-indigo-700">{formatNumber(data.confusion_matrix.true_positive)}</p>
                    <p className="mt-1 text-xs text-indigo-700/80">Buyers correctly flagged</p>
                  </div>
                </div>
                <div>
                  <DataTable
                    dense
                    columns={[
                      { key: "k", label: "Setting", render: (row) => row.label },
                      { key: "v", label: "Value", align: "right", render: (row) => row.value },
                    ]}
                    rows={[
                      { label: "Training sessions", value: formatNumber(data.split.train_sessions) },
                      { label: "Test sessions", value: formatNumber(data.split.test_sessions) },
                      { label: "Train purchase rate", value: formatPercent(data.split.train_purchase_rate) },
                      { label: "Test purchase rate", value: formatPercent(data.split.test_purchase_rate) },
                      {
                        label: "Cross-validated AUC",
                        value: `${formatDecimal(data.cross_validation.auc_mean, 3)} ± ${formatDecimal(data.cross_validation.auc_std, 3)}`,
                      },
                      { label: "Decision threshold", value: formatDecimal(data.metrics.threshold, 2) },
                    ]}
                    rowKey={(row) => row.label}
                  />
                  <div className="mt-3">
                    <Footnote>
                      {data.model.algorithm} · C = {formatDecimal(data.model.regularization_C, 2)} · solver {data.model.solver} ·{" "}
                      max_iter {data.model.max_iter}. {data.cross_validation.note}
                    </Footnote>
                  </div>
                </div>
              </div>
            </Section>
            <Section
              title="Choosing a decision threshold"
              subtitle="The 0.5 cut-off is rarely the right one for an imbalanced target. Lower thresholds flag more sessions and catch more purchases; higher thresholds flag fewer, more confidently."
            >
              <MultiLine
                data={data.thresholds.map((row) => ({
                  threshold: row.threshold,
                  precision: row.precision,
                  recall: row.recall,
                  f1: row.f1,
                }))}
                xKey="threshold"
                series={[
                  { key: "precision", label: "Precision", color: "#0ea5e9" },
                  { key: "recall", label: "Recall", color: "#10b981" },
                  { key: "f1", label: "F1", color: "#4f46e5" },
                ]}
                height={280}
                showDots
                yFormatter={(value) => formatPercent(value, 0)}
              />
              <div className="mt-5">
                <DataTable
                  columns={[
                    { key: "t", label: "Threshold", align: "right", render: (row) => formatDecimal(row.threshold, 2) },
                    { key: "n", label: "Sessions targeted", align: "right", render: (row) => formatNumber(row.sessions_targeted) },
                    { key: "share", label: "Share of test sessions", align: "right", render: (row) => formatPercent(row.share_targeted) },
                    {
                      key: "precision",
                      label: "Precision",
                      align: "right",
                      render: (row) => <span className="font-semibold text-slate-900">{formatPercent(row.precision)}</span>,
                    },
                    {
                      key: "recall",
                      label: "Recall",
                      align: "right",
                      render: (row) => <span className="font-semibold text-slate-900">{formatPercent(row.recall)}</span>,
                    },
                    { key: "f1", label: "F1", align: "right", render: (row) => formatDecimal(row.f1, 3) },
                  ]}
                  rows={data.thresholds}
                  rowKey={(row) => row.threshold}
                />
              </div>
              <div className="mt-4">
                <Footnote>
                  Precision is the share of flagged sessions that bought; recall is the share of all purchases that were
                  flagged. Sessions targeted are counted on the held-out test split ({formatNumber(data.split.test_sessions)}{" "}
                  sessions).
                </Footnote>
              </div>
            </Section>

            <Section
              title="Top-decile targeting"
              subtitle="If the team can only intervene on a tenth of sessions, this is what ranking by predicted probability buys."
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  label="Sessions in top decile"
                  value={formatNumber(data.top_decile.sessions)}
                  hint={formatPercent(data.top_decile.share_of_sessions, 0) + " of sessions"}
                />
                <MetricCard
                  label="Purchase rate in top decile"
                  value={formatPercent(data.top_decile.purchase_rate)}
                  tone="good"
                  hint={`Base rate is ${formatPercent(data.metrics.test_purchase_rate)}`}
                />
                <MetricCard
                  label="Lift vs base rate"
                  value={`${formatDecimal(data.top_decile.lift_vs_base_rate, 2)}×`}
                  tone="good"
                />
                <MetricCard
                  label="Purchases captured"
                  value={formatPercent(data.top_decile.share_of_purchases_captured)}
                  hint="Share of all test-set purchases inside the decile"
                />
              </div>
            </Section>
            <Section
              title="Model coefficients"
              subtitle="Logistic-regression coefficients on the log-odds scale after one-hot encoding, so each dummy has its own coefficient. Positive values raise the predicted probability of purchase; odds ratio = e^coefficient."
            >
              <SignedBar
                data={data.coefficients.map((row) => ({
                  feature: row.feature.length > 26 ? `${row.feature.slice(0, 24)}…` : row.feature,
                  coefficient: row.coefficient,
                }))}
                labelKey="feature"
                valueKey="coefficient"
                height={Math.max(280, data.coefficients.length * 26)}
                labelWidth={190}
                valueFormatter={(value) => value.toFixed(2)}
              />
              <div className="mt-5">
                <DataTable
                  maxHeight="420px"
                  dense
                  columns={[
                    { key: "rank", label: "#", align: "right", render: (row) => row.rank, width: "44px" },
                    { key: "feature", label: "Feature", render: (row) => <span className="font-mono text-xs text-slate-800">{row.feature}</span> },
                    { key: "kind", label: "Type", render: (row) => <Badge tone={row.kind === "numeric" ? "indigo" : "slate"}>{row.kind}</Badge> },
                    {
                      key: "coef",
                      label: "Coefficient",
                      align: "right",
                      render: (row) => (
                        <span className={row.coefficient >= 0 ? "text-indigo-700" : "text-rose-600"}>{formatDecimal(row.coefficient, 3)}</span>
                      ),
                    },
                    { key: "odds", label: "Odds ratio", align: "right", render: (row) => `${formatDecimal(row.odds_ratio, 3)}×` },
                    {
                      key: "dir",
                      label: "Effect",
                      render: (row) => (
                        <span className={row.direction === "raises" ? "text-indigo-700" : "text-rose-600"}>{row.direction}</span>
                      ),
                    },
                  ]}
                  rows={data.coefficients}
                  rowKey={(row) => row.feature}
                />
              </div>
              <div className="mt-4">
                <Footnote>
                  Odds ratios compare odds, not probabilities: a session with this flag has {formatDecimal(data.coefficients[0]?.odds_ratio ?? 1, 2)}×
                  the odds of the reference category, holding the other features fixed.
                </Footnote>
              </div>
            </Section>

            <Section
              title="Univariate drivers (chi-square)"
              subtitle="Each feature tested on its own against purchase outcome. Cramér's V (0–1) is the effect size; with thousands of sessions even tiny effects are “significant”, so judge by V rather than p."
            >
              <DataTable
                maxHeight="420px"
                dense
                columns={[
                  { key: "feature", label: "Feature", render: (row) => <span className="font-mono text-xs text-slate-800">{row.feature}</span> },
                  { key: "variable", label: "Grouping", render: (row) => <span className="text-slate-500">{row.variable}</span> },
                  { key: "groups", label: "Groups", align: "right", render: (row) => formatNumber(row.groups) },
                  { key: "chi2", label: "χ²", align: "right", render: (row) => formatDecimal(row.chi2, 1) },
                  { key: "p", label: "p-value", align: "right", render: (row) => formatPValue(row.p_value) },
                  { key: "v", label: "Cramér's V", align: "right", render: (row) => <span className="font-semibold text-slate-900">{formatDecimal(row.cramers_v, 3)}</span> },
                  {
                    key: "expected",
                    label: "Min expected",
                    align: "right",
                    render: (row) => formatDecimal(row.min_expected_count, 1),
                  },
                ]}
                rows={data.drivers}
                rowKey={(row) => row.feature}
              />
              <div className="mt-4">
                <Footnote>
                  Numeric features are binned into quartiles, categorical features are used as-is, and the reference split is the{" "}
                  {formatPercent(data.dataset.target_balance)} purchase base rate. “Min expected” is the smallest expected cell count — well above
                  the usual 5-cell rule, so the χ² approximation is safe.
                </Footnote>
              </div>
            </Section>
            <Section
              title="Buyer vs non-buyer profile"
              subtitle="Mean value of each numeric feature for sessions that purchased versus sessions that did not, with the point-biserial correlation and its p-value."
            >
              <DataTable
                dense
                columns={[
                  { key: "feature", label: "Feature", render: (row) => <span className="font-mono text-xs text-slate-800">{row.feature}</span> },
                  { key: "buyer", label: "Buyer mean", align: "right", render: (row) => formatDecimal(row.buyer_mean, 3) },
                  { key: "non", label: "Non-buyer mean", align: "right", render: (row) => formatDecimal(row.non_buyer_mean, 3) },
                  {
                    key: "diff",
                    label: "Difference",
                    align: "right",
                    render: (row) => (
                      <span className={row.difference >= 0 ? "text-indigo-700" : "text-rose-600"}>
                        {row.difference >= 0 ? "+" : ""}
                        {formatDecimal(row.difference, 3)}
                      </span>
                    ),
                  },
                  { key: "corr", label: "Correlation", align: "right", render: (row) => (row.correlation === null ? "–" : formatDecimal(row.correlation, 3)) },
                  { key: "p", label: "p-value", align: "right", render: (row) => (row.p_value === null ? "–" : formatPValue(row.p_value)) },
                ]}
                rows={data.profile}
                rowKey={(row) => row.feature}
              />
            </Section>

            <Section
              title="Example scored sessions"
              subtitle="A handful of held-out sessions with their predicted probability and what actually happened, so the model's output is concrete rather than abstract."
            >
              <DataTable
                maxHeight="420px"
                dense
                columns={[
                  { key: "month", label: "Month", render: (row) => row.month },
                  { key: "visitor", label: "Visitor type", render: (row) => row.visitor_type },
                  { key: "pages", label: "Product pages", align: "right", render: (row) => formatNumber(row.product_related_pages) },
                  {
                    key: "seconds",
                    label: "Seconds on pages",
                    align: "right",
                    render: (row) => formatNumber(row.product_related_seconds),
                  },
                  { key: "exit", label: "Exit rate", align: "right", render: (row) => formatDecimal(row.exit_rate, 3) },
                  { key: "bounce", label: "Bounce rate", align: "right", render: (row) => formatDecimal(row.bounce_rate, 3) },
                  {
                    key: "prob",
                    label: "Predicted prob.",
                    align: "right",
                    render: (row) => (
                      <span className={row.predicted_probability >= 0.5 ? "font-semibold text-indigo-700" : "text-slate-600"}>
                        {formatPercent(row.predicted_probability)}
                      </span>
                    ),
                  },
                  {
                    key: "actual",
                    label: "Actual",
                    render: (row) => (
                      <Badge tone={row.actual_purchase ? "emerald" : "slate"}>
                        {row.actual_purchase ? "Purchased" : "No purchase"}
                      </Badge>
                    ),
                  },
                ]}
                rows={data.sample_predictions}
                rowKey={(_row, index) => index}
              />
            </Section>

            <Section
              title="Leakage check"
              subtitle="What would happen if PageValues — a field the analytics tool fills in after the visit — were left in the model."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">AUC without page values (reported model)</p>
                  <p className="mt-1 text-2xl font-semibold text-emerald-700">{formatDecimal(data.leakage_check.auc_without_page_values, 3)}</p>
                </div>
                <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-500">AUC with page values (leaky)</p>
                  <p className="mt-1 text-2xl font-semibold text-rose-700">{formatDecimal(data.leakage_check.auc_with_page_values, 3)}</p>
                </div>
              </div>
              <div className="mt-4">
                <Footnote>{data.leakage_check.note}</Footnote>
              </div>
              <div className="mt-2">
                <Footnote>
                  Excluded features:{" "}
                  {Object.entries(data.parameters.excluded_features)
                    .map(([feature, reason]) => `${feature} (${reason})`)
                    .join("; ")}
                </Footnote>
              </div>
            </Section>

            <Section title="What this means" subtitle="Plain-language reading of the model.">
              <Insight>
                <p>{data.interpretation}</p>
              </Insight>
            </Section>
            <Section
              title="Method notes"
              subtitle={`Trained on ${formatNumber(data.dataset.rows_used)} sessions with ${data.dataset.features_used} encoded features; base purchase rate ${formatPercent(data.dataset.target_balance)}.`}
            >
              <MethodList methods={data.methods} />
              <div className="mt-4 space-y-1">
                <Footnote>Target: {data.dataset.target}.</Footnote>
                <Footnote>Numeric features: {data.dataset.numeric_features.join(", ")}.</Footnote>
                <Footnote>Categorical features: {data.dataset.categorical_features.join(", ")}.</Footnote>
              </div>
            </Section>

            <Section title="Limitations & honest caveats">
              <Limitations items={data.limitations} />
            </Section>
          </>
        ) : null}
      </div>
    </>
  );
}






