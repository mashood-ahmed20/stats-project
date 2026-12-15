"use client";

import { useState } from "react";
import { useAnalysis } from "@/lib/useAnalysis";
import type { RetentionPayload } from "@/lib/types";
import { CategoryBar, MultiLine, StackedColumns } from "@/components/charts";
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
import { formatCompact, formatCurrency, formatNumber, formatPercent } from "@/lib/format";

const INACTIVITY_OPTIONS = [
  { value: "60", label: "60 days" },
  { value: "90", label: "90 days (default)" },
  { value: "120", label: "120 days" },
  { value: "180", label: "180 days" },
];

export default function RetentionPage() {
  const [inactivityDays, setInactivityDays] = useState("90");
  const [topN, setTopN] = useState(10);

  const { data, loading, error, run, ranAt } = useAnalysis<RetentionPayload>("/api/analysis/retention-churn", {
    inactivity_days: Number(inactivityDays),
    top_n: topN,
  });

  return (
    <>
      <PageIntro
        eyebrow="Module 04"
        title="Retention & churn"
        description="RFM segmentation, repeat-purchase retention and churn risk on the Olist sales ledger. A customer is treated as churned when their last purchase is older than the inactivity threshold, so every number below uses the whole purchase history up to the latest invoice."
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="emerald">Olist Brazilian E-Commerce</Badge>
          <Badge tone="slate">RFM segments · retention curves · churn by value</Badge>
        </div>
      </PageIntro>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <RunBar
          loading={loading}
          onRun={() => void run()}
          ranAt={ranAt}
          note="A longer inactivity threshold counts fewer customers as churned, so the churn rate falls and the RFM segments shift."
        >
          <SelectField
            label="Inactivity threshold"
            value={inactivityDays}
            onChange={setInactivityDays}
            options={INACTIVITY_OPTIONS}
          />
          <NumberField label="Win-back list size" value={topN} min={5} max={25} onChange={setTopN} />
        </RunBar>

        {loading ? <LoadingState message="Building RFM scores, cohorts and retention curves…" /> : null}
        {error ? <ErrorNotice message={error} onRetry={() => void run()} /> : null}
        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Customers"
                value={formatNumber(data.summary.customers)}
                hint={`${formatNumber(data.summary.repeat_customers)} repeat · ${formatNumber(data.summary.one_time_customers)} one-time`}
              />
              <MetricCard
                label="Churn rate"
                value={formatPercent(data.summary.churn_rate)}
                tone={data.summary.churn_rate > 0.5 ? "bad" : "warn"}
                hint={`95% CI ${formatPercent(data.summary.churn_ci_low)}–${formatPercent(data.summary.churn_ci_high)} · inactive > ${data.parameters.inactivity_days} days`}
              />
              <MetricCard
                label="One-time buyers"
                value={formatPercent(data.summary.one_time_share)}
                hint={`Only ${formatPercent(data.repeat_retention.find((row) => row.window_days === 90)?.retention_rate ?? 0)} buy again within 90 days`}
              />
              <MetricCard
                label="Total revenue"
                value={formatCurrency(data.summary.total_revenue)}
                hint={`Median customer ${formatCurrency(data.summary.median_monetary)}`}
              />
            </div>

            <Section
              title="Repeat-purchase retention"
              subtitle="Share of identified customers who placed another invoice within each window after their first purchase. Brackets are 95% confidence intervals."
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Retention rate by window</p>
                  <CategoryBar
                    data={data.repeat_retention.map((row) => ({
                      window: `${row.window_days} days`,
                      rate: Number((row.retention_rate * 100).toFixed(1)),
                    }))}
                    labelKey="window"
                    valueKey="rate"
                    valueFormatter={(value) => `${value}%`}
                    colorByIndex
                    height={260}
                  />
                </div>
                <DataTable
                  columns={[
                    { key: "window", label: "Window", render: (row) => <span className="font-medium text-slate-800">{row.window_days} days</span> },
                    { key: "returned", label: "Returned", align: "right", render: (row) => formatNumber(row.returned) },
                    { key: "never", label: "Never returned", align: "right", render: (row) => formatNumber(row.never_returned) },
                    {
                      key: "rate",
                      label: "Retention",
                      align: "right",
                      render: (row) => (
                        <span className="font-semibold text-slate-900">
                          {formatPercent(row.retention_rate)}{" "}
                          <span className="font-normal text-slate-400">
                            ({formatPercent(row.ci_low)}–{formatPercent(row.ci_high)})
                          </span>
                        </span>
                      ),
                    },
                  ]}
                  rows={data.repeat_retention}
                  rowKey={(row) => row.window_days}
                />
              </div>
            </Section>
            <Section
              title="Cohorts by first-purchase quarter"
              subtitle="90-day retention for each acquisition cohort. Immature cohorts (not enough months elapsed to observe the full 90 days) are flagged and should be read with care."
            >
              <CategoryBar
                data={data.cohorts
                  .filter((row) => row.mature)
                  .map((row) => ({
                    cohort: row.cohort,
                    rate: Number((row.retention_rate * 100).toFixed(1)),
                  }))}
                labelKey="cohort"
                valueKey="rate"
                valueFormatter={(value) => `${value}%`}
                colorByIndex
                height={260}
                labelWidth={90}
              />
              <div className="mt-5">
                <DataTable
                  maxHeight="360px"
                  columns={[
                    { key: "cohort", label: "Cohort", render: (row) => <span className="font-medium text-slate-800">{row.cohort}</span> },
                    { key: "customers", label: "Customers", align: "right", render: (row) => formatNumber(row.customers) },
                    { key: "returned", label: "Returned ≤ 90d", align: "right", render: (row) => formatNumber(row.returned_within_90d) },
                    {
                      key: "rate",
                      label: "90-day retention",
                      align: "right",
                      render: (row) => (
                        <span className="font-semibold text-slate-900">
                          {formatPercent(row.retention_rate)}{" "}
                          <span className="font-normal text-slate-400">
                            ({formatPercent(row.ci_low)}–{formatPercent(row.ci_high)})
                          </span>
                        </span>
                      ),
                    },
                    {
                      key: "mature",
                      label: "Status",
                      render: (row) => (
                        <Badge tone={row.mature ? "emerald" : "amber"}>{row.mature ? "Mature" : "Immature"}</Badge>
                      ),
                    },
                  ]}
                  rows={data.cohorts}
                  rowKey={(row) => row.cohort}
                />
              </div>
              <div className="mt-4">
                <Footnote>{data.dataset.notes}</Footnote>
              </div>
            </Section>

            <Section
              title="Monthly activity"
              subtitle="Active customers per month split into first-time buyers and returning customers. Growth in the returning band is the retention signal."
            >
              <StackedColumns
                data={data.monthly_activity.map((row) => ({
                  label: row.label,
                  new: row.new_customers,
                  returning: row.returning_customers,
                }))}
                xKey="label"
                series={[
                  { key: "new", label: "New customers", color: "#0ea5e9" },
                  { key: "returning", label: "Returning customers", color: "#10b981" },
                ]}
                height={300}
              />
              <div className="mt-5">
                <MultiLine
                  data={data.monthly_activity.map((row) => ({
                    label: row.label,
                    active: row.active_customers,
                  }))}
                  xKey="label"
                  series={[{ key: "active", label: "Active customers" }]}
                  height={240}
                  showLegend={false}
                />
              </div>
            </Section>
            <Section
              title="RFM segments"
              subtitle="Customers scored on Recency, Frequency and Monetary value (1–5 each), then grouped into named segments. Each segment comes with a suggested action."
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Share of revenue by segment</p>
                  <CategoryBar
                    data={data.rfm_segments.map((row) => ({
                      segment: row.segment,
                      share: Number((row.share_of_revenue * 100).toFixed(1)),
                    }))}
                    labelKey="segment"
                    valueKey="share"
                    valueFormatter={(value) => `${value}%`}
                    horizontal
                    colorByIndex
                    height={Math.max(240, data.rfm_segments.length * 34)}
                    labelWidth={140}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Customers by RFM score</p>
                  <CategoryBar
                    data={data.rfm_score_distribution.map((row) => ({
                      score: `${row.rfm_score}`,
                      customers: row.customers,
                    }))}
                    labelKey="score"
                    valueKey="customers"
                    valueFormatter={(value) => formatCompact(value)}
                    colorByIndex
                    height={Math.max(240, data.rfm_segments.length * 34)}
                    labelWidth={60}
                  />
                  <Footnote>Composite RFM score (3–15), higher is more valuable.</Footnote>
                </div>
              </div>

              <div className="mt-5">
                <DataTable
                  maxHeight="460px"
                  dense
                  columns={[
                    { key: "segment", label: "Segment", render: (row) => <span className="font-medium text-slate-900">{row.segment}</span> },
                    { key: "customers", label: "Customers", align: "right", render: (row) => formatNumber(row.customers) },
                    { key: "share", label: "Share", align: "right", render: (row) => formatPercent(row.share_of_customers) },
                    { key: "revenue", label: "Revenue", align: "right", render: (row) => formatCurrency(row.revenue) },
                    {
                      key: "rev_share",
                      label: "Rev. share",
                      align: "right",
                      render: (row) => <span className="font-semibold text-slate-900">{formatPercent(row.share_of_revenue)}</span>,
                    },
                    { key: "recency", label: "Recency (d)", align: "right", render: (row) => formatNumber(row.median_recency_days) },
                    { key: "frequency", label: "Frequency", align: "right", render: (row) => formatNumber(row.median_frequency) },
                    { key: "monetary", label: "Monetary", align: "right", render: (row) => formatCurrency(row.median_monetary) },
                    {
                      key: "churn",
                      label: "Churn rate",
                      align: "right",
                      render: (row) => (
                        <span className={row.churn_rate >= 0.8 ? "font-semibold text-rose-600" : "text-slate-700"}>
                          {formatPercent(row.churn_rate)}
                        </span>
                      ),
                    },
                    { key: "action", label: "Action", render: (row) => <span className="text-slate-600">{row.action}</span> },
                  ]}
                  rows={data.rfm_segments}
                  rowKey={(row) => row.segment}
                />
              </div>
            </Section>
            <Section
              title="Churn by customer value"
              subtitle="Customers split into monetary-value quartiles. The churn rate is the share whose last purchase is older than the inactivity threshold, with 95% confidence intervals."
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Churn rate by value quartile</p>
                  <CategoryBar
                    data={data.churn_by_value.map((row) => ({
                      quartile: row.quartile.replace(" lowest value", " (low)").replace(" highest value", " (high)"),
                      rate: Number((row.churn_rate * 100).toFixed(1)),
                    }))}
                    labelKey="quartile"
                    valueKey="rate"
                    valueFormatter={(value) => `${value}%`}
                    colorByIndex
                    height={260}
                    labelWidth={110}
                  />
                </div>
                <DataTable
                  columns={[
                    { key: "quartile", label: "Quartile", render: (row) => <span className="font-medium text-slate-800">{row.quartile}</span> },
                    { key: "customers", label: "Customers", align: "right", render: (row) => formatNumber(row.customers) },
                    { key: "churned", label: "Churned", align: "right", render: (row) => formatNumber(row.churned) },
                    { key: "monetary", label: "Median spend", align: "right", render: (row) => formatCurrency(row.median_monetary) },
                    {
                      key: "rate",
                      label: "Churn rate",
                      align: "right",
                      render: (row) => (
                        <span className={row.churn_rate >= 0.5 ? "font-semibold text-rose-600" : "text-slate-700"}>
                          {formatPercent(row.churn_rate)}
                          <span className="ml-1 font-normal text-slate-400">
                            ({formatPercent(row.ci_low)}–{formatPercent(row.ci_high)})
                          </span>
                        </span>
                      ),
                    },
                  ]}
                  rows={data.churn_by_value}
                  rowKey={(row) => row.quartile}
                />
              </div>
            </Section>

            <Section
              title="Win-back list"
              subtitle="Churned customers ordered by lifetime value: the highest-value lapsed accounts worth a targeted reactivation effort first."
            >
              <DataTable
                dense
                columns={[
                  { key: "rank", label: "#", align: "right", render: (_row, index) => index + 1, width: "44px" },
                  { key: "id", label: "Customer id", render: (row) => <span className="font-mono text-xs text-slate-700">{row.customer_id}</span> },
                  { key: "recency", label: "Days since last order", align: "right", render: (row) => formatNumber(row.recency_days) },
                  { key: "frequency", label: "Orders", align: "right", render: (row) => formatNumber(row.frequency) },
                  { key: "monetary", label: "Lifetime value", align: "right", render: (row) => <span className="font-semibold text-slate-900">{formatCurrency(row.monetary)}</span> },
                  { key: "segment", label: "Segment", render: (row) => <Badge tone="amber">{row.segment}</Badge> },
                ]}
                rows={data.win_back_list}
                rowKey={(row) => row.customer_id}
                emptyMessage="No churned customers in the top list for this threshold."
              />
              <div className="mt-4">
                <Insight>
                  <p>{data.interpretation}</p>
                </Insight>
              </div>
            </Section>

            <Section title="Method notes" subtitle="How RFM scores, cohorts, retention and churn are defined.">
              <MethodList methods={data.methods} />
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




