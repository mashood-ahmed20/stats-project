"use client";

import { useState } from "react";
import { useAnalysis } from "@/lib/useAnalysis";
import type { BehaviourPayload } from "@/lib/types";
import { CategoryBar, MultiLine } from "@/components/charts";
import {
  Badge,
  DataTable,
  ErrorNotice,
  Footnote,
  Insight,
  KeyValueList,
  Limitations,
  LoadingState,
  MethodList,
  MetricCard,
  NumberField,
  PageIntro,
  RunBar,
  Section,
  type Column,
} from "@/components/ui";
import { formatCompact, formatDecimal, formatNumber, formatPercent, formatPValue } from "@/lib/format";

export default function BehaviourPage() {
  const [gap, setGap] = useState(30);
  const { data, loading, error, run, ranAt } = useAnalysis<BehaviourPayload>("/api/analysis/customer-behaviour", {
    session_gap_minutes: gap,
  });

  return (
    <>
      <PageIntro
        eyebrow="Module 01"
        title="Customer behaviour & funnel"
        description="Sessionises the Retailrocket event log (view → cart → transaction) and tests the Online Shoppers Intention dataset for a relationship between visitor type and purchase. Funnel steps, session sizes and hypothesis tests are all computed on the raw CSVs."
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="indigo">Retailrocket events</Badge>
          <Badge tone="indigo">Online Shoppers Intention</Badge>
          <Badge tone="slate">Chi-square · Spearman/Pearson · Wilson CI</Badge>
        </div>
      </PageIntro>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <RunBar
          loading={loading}
          onRun={() => void run()}
          ranAt={ranAt}
          note="Retailrocket has no session IDs, so sessions are rebuilt from an inactivity gap. Changing the gap rebuilds every session metric."
        >
          <NumberField
            label="Session gap (minutes)"
            value={gap}
            min={5}
            max={240}
            step={5}
            onChange={setGap}
            hint="5–240, default 30"
          />
        </RunBar>

        {loading ? <LoadingState message="Sessionising 2.7M events and testing purchase rates…" /> : null}
        {error ? <ErrorNotice message={error} onRetry={() => void run()} /> : null}

        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Events analysed"
                value={formatCompact(data.retailrocket.totals.events)}
                hint={`${formatNumber(data.retailrocket.totals.unique_visitors)} unique visitors`}
              />
              <MetricCard
                label="Visitors who bought"
                value={formatCompact(data.retailrocket.visitor_funnel.visitors_with_transaction)}
                hint={`${formatPercent(
                  data.retailrocket.visitor_funnel.visitors_with_transaction / data.retailrocket.totals.unique_visitors,
                )} of all visitors`}
              />
              <MetricCard
                label="Sessions"
                value={formatCompact(data.retailrocket.sessions.total_sessions)}
                hint={`${formatPercent(data.retailrocket.sessions.sessions_with_cart_share)} contain a cart add`}
              />
              <MetricCard
                label="Online Shoppers purchase rate"
                value={formatPercent(data.online_shoppers.purchase_rate.rate)}
                hint={`95% CI ${formatPercent(data.online_shoppers.purchase_rate.low)} – ${formatPercent(
                  data.online_shoppers.purchase_rate.high,
                )}`}
              />
            </div>

            <Section
              title="Event mix in the Retailrocket log"
              subtitle="Almost every recorded action is a product view; cart additions and transactions are rare events, which is why every later metric uses rates rather than raw counts."
            >
              <CategoryBar
                data={data.retailrocket.event_counts.map((row) => ({ label: row.label, count: row.count }))}
                labelKey="label"
                valueKey="count"
                horizontal
                colorByIndex
                height={200}
                valueFormatter={(value) => formatCompact(value)}
                labelWidth={130}
              />
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {data.retailrocket.event_counts.map((row) => (
                  <div key={row.event} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
                    <p className="text-xs font-semibold text-slate-600">{row.label}</p>
                    <p className="mt-0.5 text-sm text-slate-800">
                      {formatNumber(row.count)} <span className="text-xs text-slate-500">({formatPercent(row.share, 2)})</span>
                    </p>
                  </div>
                ))}
              </div>
              <Footnote>
                Log covers {data.retailrocket.totals.date_range.start.slice(0, 10)} →{" "}
                {data.retailrocket.totals.date_range.end.slice(0, 10)} with{" "}
                {formatNumber(data.retailrocket.totals.unique_items)} distinct items.
              </Footnote>
            </Section>

            <Section
              title="Visitor funnel: view → cart → purchase"
              subtitle="Each step counts distinct visitors, so the drop-off is not distorted by how many events a single visitor generates."
            >
              <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
                <CategoryBar
                  data={data.retailrocket.visitor_funnel.steps.map((step) => ({
                    step: step.step.replace("Viewed a product and ", "").replace("Viewed, ", ""),
                    visitors: step.visitors,
                  }))}
                  labelKey="step"
                  valueKey="visitors"
                  horizontal
                  height={220}
                  colorByIndex
                  valueFormatter={(value) => formatCompact(value)}
                  labelWidth={190}
                />
                <DataTable
                  columns={[
                    {
                      key: "step",
                      label: "Funnel step",
                      render: (row) => <span className="text-slate-800">{row.step}</span>,
                    },
                    { key: "visitors", label: "Visitors", align: "right", render: (row) => formatNumber(row.visitors) },
                    {
                      key: "all",
                      label: "% of visitors",
                      align: "right",
                      render: (row) => formatPercent(row.share_of_all_visitors, 2),
                    },
                    {
                      key: "prev",
                      label: "Step conversion",
                      align: "right",
                      render: (row) =>
                        row.share_of_previous_step === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span className="font-medium text-slate-900">{formatPercent(row.share_of_previous_step)}</span>
                        ),
                    },
                  ]}
                  rows={data.retailrocket.visitor_funnel.steps}
                />
              </div>
              <div className="mt-4">
                <Insight>
                  <p>
                    {formatPercent(data.retailrocket.visitor_funnel.steps[1]?.share_of_previous_step ?? 0, 2)} of product
                    viewers ever add something to the cart, but{" "}
                    {formatPercent(data.retailrocket.visitor_funnel.steps[2]?.share_of_previous_step ?? 0)} of those
                    cart-adders complete a transaction. The cart step is the bottleneck — the natural place to test
                    incentives, shipping clarity and checkout friction.
                  </p>
                </Insight>
              </div>
            </Section>

            <Section title="Session engagement" subtitle={data.retailrocket.sessions.definition}>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard label="Total sessions" value={formatCompact(data.retailrocket.sessions.total_sessions)} />
                <MetricCard
                  label="Median events / session"
                  value={formatDecimal(data.retailrocket.sessions.events_per_session.median, 1)}
                  hint={`Mean ${formatDecimal(data.retailrocket.sessions.events_per_session.mean)}`}
                />
                <MetricCard
                  label="Sessions with a cart add"
                  value={formatCompact(data.retailrocket.sessions.sessions_with_cart)}
                  hint={formatPercent(data.retailrocket.sessions.sessions_with_cart_share)}
                />
                <MetricCard
                  label="Sessions with a transaction"
                  value={formatCompact(data.retailrocket.sessions.sessions_with_transaction)}
                  hint={formatPercent(data.retailrocket.sessions.sessions_with_transaction_share)}
                />
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Session length distribution</h3>
                  <CategoryBar
                    data={data.retailrocket.sessions.size_distribution.map((row) => ({
                      bucket: row.bucket,
                      share: Number((row.share * 100).toFixed(2)),
                    }))}
                    labelKey="bucket"
                    valueKey="share"
                    height={260}
                    valueFormatter={(value) => `${value.toFixed(1)}%`}
                  />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Engagement summary</h3>
                  <DataTable
                    dense
                    columns={[
                      { key: "metric", label: "Measure", render: (row) => row.metric },
                      { key: "mean", label: "Mean", align: "right", render: (row) => formatDecimal(row.mean) },
                      { key: "median", label: "Median", align: "right", render: (row) => formatDecimal(row.median, 1) },
                      { key: "max", label: "Max", align: "right", render: (row) => formatNumber(row.max) },
                    ]}
                    rows={[
                      { metric: "Events per session", ...data.retailrocket.sessions.events_per_session },
                      { metric: "Events per visitor", ...data.retailrocket.sessions.events_per_visitor },
                      { metric: "Sessions per visitor", ...data.retailrocket.sessions.sessions_per_visitor },
                      { metric: "Cart adds per session", ...data.retailrocket.sessions.cart_additions_per_session },
                      { metric: "Items per transaction", ...data.retailrocket.sessions.items_per_transaction },
                    ]}
                  />
                  <Footnote>
                    Long tails are expected: a handful of power users generate thousands of events, so the median
                    describes the typical visitor far better than the mean.
                  </Footnote>
                </div>
              </div>

              <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Views vs cart additions</p>
                <p className="mt-1 text-sm leading-6 text-slate-700">
                  <span className="text-lg font-semibold text-slate-900">
                    r = {formatDecimal(data.retailrocket.relationship.result.r, 3)}
                  </span>{" "}
                  across {formatNumber(data.retailrocket.relationship.result.n)} visitors (
                  {data.retailrocket.relationship.method}). {data.retailrocket.relationship.interpretation}
                </p>
              </div>
            </Section>

            <Section
              title="Visitor type vs purchase (Online Shoppers Intention)"
              subtitle={`${formatNumber(data.online_shoppers.purchase_rate.successes)} of ${formatNumber(
                data.online_shoppers.purchase_rate.n,
              )} sessions ended in a purchase. Bars show each visitor type's purchase rate with a 95% Wilson interval.`}
            >
              <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
                <CategoryBar
                  data={data.online_shoppers.visitor_type_rates.map((row) => ({
                    type: row.visitor_type.replaceAll("_", " "),
                    rate: Number((row.purchase_rate * 100).toFixed(2)),
                  }))}
                  labelKey="type"
                  valueKey="rate"
                  horizontal
                  height={220}
                  colorByIndex
                  valueFormatter={(value) => `${value.toFixed(1)}%`}
                  labelWidth={140}
                />
                <DataTable
                  columns={[
                    { key: "type", label: "Visitor type", render: (row) => row.visitor_type.replaceAll("_", " ") },
                    { key: "sessions", label: "Sessions", align: "right", render: (row) => formatNumber(row.sessions) },
                    { key: "rate", label: "Purchase rate", align: "right", render: (row) => formatPercent(row.purchase_rate) },
                    {
                      key: "ci",
                      label: "95% CI",
                      align: "right",
                      render: (row) => `${formatPercent(row.ci_low)} – ${formatPercent(row.ci_high)}`,
                    },
                  ]}
                  rows={data.online_shoppers.visitor_type_rates}
                />
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard label="Chi-square" value={formatDecimal(data.online_shoppers.chi_square.chi2, 1)} hint={`df = ${data.online_shoppers.chi_square.dof}`} />
                <MetricCard
                  label="p-value"
                  value={data.online_shoppers.chi_square.p_value < 0.001 ? "< 0.001" : formatDecimal(data.online_shoppers.chi_square.p_value, 3)}
                  tone={data.online_shoppers.chi_square.p_value < 0.05 ? "good" : "default"}
                  hint="Significant below 0.05"
                />
                <MetricCard
                  label="Cramér's V"
                  value={formatDecimal(data.online_shoppers.chi_square.cramers_v, 3)}
                  hint="0 = no association, 1 = perfect"
                />
                <MetricCard
                  label="Min expected count"
                  value={formatDecimal(data.online_shoppers.chi_square.min_expected_count, 1)}
                  hint={data.online_shoppers.chi_square.min_expected_count >= 5 ? "Test assumption satisfied" : "Below 5 — interpret with care"}
                />
              </div>
              <Footnote>{data.online_shoppers.chi_square.interpretation}</Footnote>
            </Section>
            <Section
              title="Seasonality and engagement descriptives"
              subtitle="Monthly session volume and purchase rate come from the same Online Shoppers file; the descriptive table shows how skewed the engagement measures are."
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Sessions per month</h3>
                  <MultiLine
                    data={data.online_shoppers.monthly_sessions.map((row) => ({
                      month: row.month,
                      sessions: row.sessions,
                    }))}
                    xKey="month"
                    series={[{ key: "sessions", label: "Sessions" }]}
                    height={240}
                    showLegend={false}
                    showDots
                  />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Purchase rate per month</h3>
                  <MultiLine
                    data={data.online_shoppers.monthly_sessions.map((row) => ({
                      month: row.month,
                      rate: Number((row.purchase_rate * 100).toFixed(2)),
                    }))}
                    xKey="month"
                    series={[{ key: "rate", label: "Purchase rate (%)", color: "#10b981" }]}
                    height={240}
                    showLegend={false}
                    showDots
                    yFormatter={(value) => `${value.toFixed(0)}%`}
                  />
                </div>
              </div>
              <Footnote>
                Months are ordered as they appear in the file (Feb → Dec), not calendrically — treat the shape as a
                seasonal signal, not a time series.
              </Footnote>

              <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-800">Engagement measures (whole dataset)</h3>
              <DataTable
                dense
                columns={[
                  { key: "field", label: "Field", render: (row) => row.field },
                  { key: "n", label: "n", align: "right", render: (row) => formatNumber(row.n) },
                  { key: "mean", label: "Mean", align: "right", render: (row) => formatDecimal(row.mean) },
                  { key: "median", label: "Median", align: "right", render: (row) => formatDecimal(row.median, 1) },
                  { key: "std", label: "Std dev", align: "right", render: (row) => formatDecimal(row.std) },
                  { key: "min", label: "Min", align: "right", render: (row) => formatDecimal(row.min) },
                  { key: "max", label: "Max", align: "right", render: (row) => formatDecimal(row.max) },
                ]}
                rows={data.online_shoppers.descriptive}
              />
            </Section>

            <Insight title="What this module tells you">
              <p>
                The Retailrocket funnel is extremely top-heavy: nearly every visitor views a product, roughly{" "}
                {formatPercent(data.retailrocket.visitor_funnel.steps[1]?.share_of_all_visitors ?? 0, 2)} add to cart,
                and {formatPercent(data.retailrocket.visitor_funnel.steps[2]?.share_of_all_visitors ?? 0, 2)} buy.
                Cart additions are the scarce behaviour, so cart-related experiments reach very few people per session
                and should be judged on downstream conversion, not click-through.
              </p>
              <p>
                In the Online Shoppers file, new visitors purchase at{" "}
                {formatPercent(
                  data.online_shoppers.visitor_type_rates.find((row) => row.visitor_type === "New_Visitor")?.purchase_rate ?? 0,
                )}
                versus{" "}
                {formatPercent(
                  data.online_shoppers.visitor_type_rates.find((row) => row.visitor_type === "Returning_Visitor")?.purchase_rate ?? 0,
                )}{" "}
                for returning visitors. The chi-square test says the difference is unlikely to be noise, but Cramér's V
                of {formatDecimal(data.online_shoppers.chi_square.cramers_v, 3)} shows the association is weak — visitor
                type alone will not let you target buyers.
              </p>
            </Insight>
            <Section title="Method notes" subtitle="What was measured, how, and with which assumptions.">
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

