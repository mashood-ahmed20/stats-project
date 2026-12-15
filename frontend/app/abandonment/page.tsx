"use client";

import { useState } from "react";
import { useAnalysis } from "@/lib/useAnalysis";
import type { CartPayload } from "@/lib/types";
import { CategoryBar } from "@/components/charts";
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
import { formatCompact, formatDecimal, formatNumber, formatPercent } from "@/lib/format";

const WINDOW_OPTIONS = [
  { value: "6", label: "6 hours" },
  { value: "24", label: "24 hours (default)" },
  { value: "48", label: "48 hours" },
  { value: "72", label: "72 hours" },
  { value: "168", label: "7 days" },
];

export default function AbandonmentPage() {
  const [windowHours, setWindowHours] = useState("24");
  const [minCartAdditions, setMinCartAdditions] = useState(10);
  const [topN, setTopN] = useState(15);

  const { data, loading, error, run, ranAt } = useAnalysis<CartPayload>("/api/analysis/cart-abandonment", {
    window_hours: Number(windowHours),
    min_cart_additions: minCartAdditions,
    top_n: topN,
  });

  return (
    <>
      <PageIntro
        eyebrow="Module 03"
        title="Cart abandonment"
        description="Every add-to-cart event is matched to a later purchase of the same item by the same visitor. If no matching purchase arrives inside the window, the cart counts as abandoned. Because the event log has no basket identifiers, this is the closest measurable proxy for a real abandoned basket."
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="amber">Online Shoppers Purchasing Intention</Badge>
          <Badge tone="slate">Cart-add → purchase matching · recovery delay</Badge>
        </div>
      </PageIntro>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <RunBar
          loading={loading}
          onRun={() => void run()}
          ranAt={ranAt}
          note="A wider window can only reclassify abandoned carts as recovered, so the abandonment rate falls as the window grows."
        >
          <SelectField label="Matching window" value={windowHours} onChange={setWindowHours} options={WINDOW_OPTIONS} />
          <NumberField
            label="Min cart additions"
            value={minCartAdditions}
            min={1}
            max={5000}
            step={5}
            onChange={setMinCartAdditions}
            hint="To rank an item"
          />
          <NumberField label="Rows to return" value={topN} min={5} max={50} onChange={setTopN} />
        </RunBar>

        {loading ? <LoadingState message="Matching cart additions to later purchases…" /> : null}
        {error ? <ErrorNotice message={error} onRetry={() => void run()} /> : null}
        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Abandonment rate"
                value={formatPercent(data.overall.abandonment_rate)}
                tone={data.overall.abandonment_rate > 0.5 ? "bad" : "warn"}
                hint={`${formatNumber(data.overall.abandoned_carts)} of ${formatNumber(data.overall.cart_additions)} cart adds`}
              />
              <MetricCard
                label="Recovered carts"
                value={formatNumber(data.overall.recovered_carts)}
                tone="good"
                hint={`${formatPercent(data.overall.recovery_rate)} bought inside ${formatDecimal(data.overall.matching_window_hours, 0)}h`}
              />
              <MetricCard
                label="Median recovery delay"
                value={`${formatDecimal(data.delay_to_purchase_hours.summary.median, 2)}h`}
                hint={`75% recover within ${formatDecimal(data.delay_to_purchase_hours.quantiles.p75 ?? 0, 2)}h`}
              />
              <MetricCard
                label="Visitors who carted"
                value={formatCompact(data.overall.visitors_with_cart)}
                hint={`${formatCompact(data.overall.items_carted)} distinct items carted`}
              />
            </div>

            <Section
              title="Where the carts go"
              subtitle="Cart-level view: each add-to-cart is a chance to convert, and a recovery is any matching purchase inside the window."
            >
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-500">Abandoned</p>
                  <p className="mt-1 text-2xl font-semibold text-rose-700">{formatNumber(data.overall.abandoned_carts)}</p>
                  <p className="mt-1 text-xs text-rose-600/80">{formatPercent(data.overall.abandonment_rate)} of cart additions</p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">Recovered</p>
                  <p className="mt-1 text-2xl font-semibold text-emerald-700">{formatNumber(data.overall.recovered_carts)}</p>
                  <p className="mt-1 text-xs text-emerald-700/80">{formatPercent(data.overall.recovery_rate)} of cart additions</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Purchases with no cart in window</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-800">
                    {formatNumber(data.purchases.purchases_without_cart_in_window)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatPercent(data.purchases.share_without_cart)} of {formatNumber(data.purchases.transaction_events)} transactions
                  </p>
                </div>
              </div>
              <div className="mt-4">
                <Footnote>
                  Recovery quantiles for the {formatNumber(data.delay_to_purchase_hours.summary.n)} recovered carts: median{" "}
                  {formatDecimal(data.delay_to_purchase_hours.summary.median, 2)}h, p75{" "}
                  {formatDecimal(data.delay_to_purchase_hours.quantiles.p75 ?? 0, 2)}h, p90{" "}
                  {formatDecimal(data.delay_to_purchase_hours.quantiles.p90 ?? 0, 2)}h. {data.delay_to_purchase_hours.note}{" "}
                  {data.purchases.note}
                </Footnote>
              </div>
            </Section>
            <Section
              title="Abandonment by cart intensity"
              subtitle="Visitors grouped by how many items they added to a cart. The rate compares abandoned carts with all cart additions in each group."
            >
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Abandonment rate by group</p>
                  <CategoryBar
                    data={data.cart_intensity.map((row) => ({
                      bucket: row.bucket,
                      rate: Number((row.abandonment_rate * 100).toFixed(1)),
                    }))}
                    labelKey="bucket"
                    valueKey="rate"
                    valueFormatter={(value) => `${value}%`}
                    colorByIndex
                    height={260}
                  />
                </div>
                <DataTable
                  columns={[
                    { key: "bucket", label: "Cart adds", render: (row) => <span className="font-medium text-slate-800">{row.bucket}</span> },
                    { key: "visitors", label: "Visitors", align: "right", render: (row) => formatNumber(row.visitors) },
                    { key: "carts", label: "Carts", align: "right", render: (row) => formatNumber(row.cart_additions) },
                    { key: "abandoned", label: "Abandoned", align: "right", render: (row) => formatNumber(row.abandoned_carts) },
                    {
                      key: "rate",
                      label: "Abandon rate",
                      align: "right",
                      render: (row) => (
                        <span className={row.abandonment_rate >= 0.7 ? "font-semibold text-rose-600" : "text-slate-700"}>
                          {formatPercent(row.abandonment_rate)}
                        </span>
                      ),
                    },
                  ]}
                  rows={data.cart_intensity}
                  rowKey={(row) => row.bucket}
                />
              </div>
              <div className="mt-4">
                <Insight>
                  <p>{data.interpretation}</p>
                </Insight>
              </div>
            </Section>

            <Section
              title="Items abandoned most often"
              subtitle="Ranked by abandoned carts. Items need at least the minimum number of cart additions to appear, so the list is not dominated by one-off events."
            >
              <DataTable
                maxHeight="420px"
                columns={[
                  { key: "rank", label: "#", align: "right", render: (row) => row.rank, width: "44px" },
                  { key: "item", label: "Item id", render: (row) => <span className="font-mono text-xs text-slate-700">{row.item_id}</span> },
                  { key: "carts", label: "Cart adds", align: "right", render: (row) => formatNumber(row.cart_additions) },
                  { key: "visitors", label: "Visitors", align: "right", render: (row) => formatNumber(row.visitors) },
                  { key: "recovered", label: "Recovered", align: "right", render: (row) => formatNumber(row.recovered_carts) },
                  { key: "abandoned", label: "Abandoned", align: "right", render: (row) => formatNumber(row.abandoned_carts) },
                  {
                    key: "rate",
                    label: "Abandon rate",
                    align: "right",
                    render: (row) => (
                      <span className={row.abandonment_rate >= 0.8 ? "font-semibold text-rose-600" : "text-slate-700"}>
                        {formatPercent(row.abandonment_rate)}
                      </span>
                    ),
                  },
                ]}
                rows={data.top_abandoned_items}
                rowKey={(row) => row.item_id}
                emptyMessage="No item reached the minimum number of cart additions. Lower the threshold and run again."
              />
            </Section>
            <Section
              title="Session-level check"
              subtitle={data.sessions.definition}
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <MetricCard label="Sessions with a cart" value={formatNumber(data.sessions.sessions_with_cart)} />
                <MetricCard
                  label="Converted in-session"
                  value={formatNumber(data.sessions.cart_sessions_with_purchase)}
                  tone="good"
                  hint={formatPercent(data.sessions.session_conversion_rate)}
                />
                <MetricCard
                  label="Left without buying"
                  value={formatNumber(data.sessions.cart_sessions_without_purchase)}
                  tone="bad"
                  hint={formatPercent(1 - data.sessions.session_conversion_rate)}
                />
              </div>
              <div className="mt-4">
                <Footnote>{data.sessions.note}</Footnote>
              </div>
            </Section>

            <Section title="Method notes" subtitle="How cart additions are matched to purchases and how the rates are defined.">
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



