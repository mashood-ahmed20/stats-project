"use client";

import { useState } from "react";
import { useAnalysis } from "@/lib/useAnalysis";
import { buildQuery, fetchJson } from "@/lib/api";
import type { ProductMatch, RecommendationsPayload, RelatedPayload } from "@/lib/types";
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
  TextField,
} from "@/components/ui";
import { formatCompact, formatDecimal, formatNumber, formatPercent } from "@/lib/format";

const MAX_PRODUCT_OPTIONS = [
  { value: "500", label: "500 products (fastest)" },
  { value: "1500", label: "1,500 products (default)" },
  { value: "2500", label: "2,500 products (slower)" },
];

export default function RecommendationsPage() {
  const [maxProducts, setMaxProducts] = useState("1500");
  const [minPairCount, setMinPairCount] = useState(30);
  const [minSupport, setMinSupport] = useState(0.002);
  const [topN, setTopN] = useState(15);

  const { data, loading, error, run, ranAt } = useAnalysis<RecommendationsPayload>(
    "/api/analysis/product-recommendations",
    {
      max_products: Number(maxProducts),
      min_pair_count: minPairCount,
      min_support: minSupport,
      top_n: topN,
    },
  );

  return (
    <>
      <PageIntro
        eyebrow="Module 02"
        title="Product recommendations"
        description="Market-basket analysis on Instacart orders: how often products appear together (support), how reliably one implies the other (confidence) and how much better than chance that is (lift). Lift above 1 means the pairing is genuinely stronger than random co-occurrence."
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="indigo">Instacart order_products__train</Badge>
          <Badge tone="slate">Pair co-occurrence · support · confidence · lift</Badge>
        </div>
      </PageIntro>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <RunBar
          loading={loading}
          onRun={() => void run()}
          ranAt={ranAt}
          note="Raising the product cap widens coverage but costs memory and time; raising min pair count removes one-off coincidences."
        >
          <SelectField label="Product cap" value={maxProducts} onChange={setMaxProducts} options={MAX_PRODUCT_OPTIONS} />
          <NumberField label="Min pair count" value={minPairCount} min={1} max={5000} step={5} onChange={setMinPairCount} />
          <NumberField
            label="Min support"
            value={minSupport}
            min={0}
            max={0.5}
            step={0.001}
            onChange={setMinSupport}
            hint="Share of baskets"
          />
          <NumberField label="Rows to return" value={topN} min={5} max={50} onChange={setTopN} />
        </RunBar>

        {loading ? <LoadingState message="Building the Instacart basket matrix and scoring pairs…" /> : null}
        {error ? <ErrorNotice message={error} onRetry={() => void run()} /> : null}

        <ProductLookup maxProducts={Number(maxProducts)} minPairCount={minPairCount} />

        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Baskets analysed"
                value={formatCompact(data.dataset.baskets_used)}
                hint={`${formatNumber(data.dataset.users_in_dataset)} users in the dataset`}
              />
              <MetricCard
                label="Avg items per basket"
                value={formatDecimal(data.dataset.mean_items_per_basket, 2)}
                hint={`${formatCompact(data.dataset.basket_rows_used)} basket rows`}
              />
              <MetricCard
                label="Products in matrix"
                value={formatNumber(data.sample.products_considered)}
                hint={`${formatPercent(data.sample.basket_row_coverage)} of basket rows covered`}
              />
              <MetricCard
                label="Pairs evaluated"
                value={formatCompact(data.pairs_evaluated)}
                hint={`${data.top_pairs.length} rules returned`}
              />
            </div>

            <Section
              title="Strongest product pairs (ranked by lift)"
              subtitle="Support = share of baskets containing the pair. Confidence = share of A-baskets that also contain B. Lift = confidence ÷ B's own support; 1.0 is chance level."
            >
              <CategoryBar
                data={data.top_pairs.slice(0, 10).map((row) => ({
                  pair: `${row.product_a_name} + ${row.product_b_name}`.slice(0, 34),
                  lift: Number(row.lift.toFixed(3)),
                }))}
                labelKey="pair"
                valueKey="lift"
                horizontal
                height={Math.max(220, data.top_pairs.slice(0, 10).length * 30)}
                colorByIndex
                valueFormatter={(value) => `${value.toFixed(2)}×`}
                labelWidth={230}
              />

              <div className="mt-5">
                <DataTable
                  maxHeight="420px"
                  columns={[
                    { key: "rank", label: "#", align: "right", render: (row) => row.rank, width: "40px" },
                    {
                      key: "pair",
                      label: "Pair",
                      render: (row) => (
                        <span>
                          <span className="font-medium text-slate-900">{row.product_a_name}</span>
                          <span className="text-slate-400"> + </span>
                          <span className="text-slate-700">{row.product_b_name}</span>
                        </span>
                      ),
                    },
                    { key: "baskets", label: "Baskets", align: "right", render: (row) => formatNumber(row.baskets_with_pair) },
                    { key: "support", label: "Support", align: "right", render: (row) => formatPercent(row.support, 3) },
                    { key: "confidence", label: "Confidence", align: "right", render: (row) => formatPercent(row.confidence) },
                    {
                      key: "lift",
                      label: "Lift",
                      align: "right",
                      render: (row) => (
                        <span className={row.lift >= 1 ? "font-semibold text-emerald-700" : "text-slate-600"}>
                          {formatDecimal(row.lift)}×
                        </span>
                      ),
                    },
                  ]}
                  rows={data.top_pairs}
                  rowKey={(row) => `${row.product_a_id}-${row.product_b_id}`}
                />
              </div>
              <Footnote>
                Products considered: the {formatNumber(data.sample.products_considered)} most frequent items in{" "}
                {data.sample.basket_source}. {data.sample.note}
              </Footnote>
              <div className="mt-4">
                <Insight title="What this means">
                  <p>{data.pair_interpretation}</p>
                  <p>
                    Use confidence to decide what to show next to an item ("
                    {formatPercent(data.top_pairs[0]?.confidence ?? 0)} of baskets with{" "}
                    {data.top_pairs[0]?.product_a_name ?? "the top item"} also contained{" "}
                    {data.top_pairs[0]?.product_b_name ?? "its partner"}"), and lift to decide whether that suggestion
                    is better than simply recommending a popular product.
                  </p>
                </Insight>
              </div>
            </Section>
            <Section title="Method notes" subtitle="How the association rules are built and filtered.">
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

function ProductLookup({ maxProducts, minPairCount }: { maxProducts: number; minPairCount: number }) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<ProductMatch[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [related, setRelated] = useState<RelatedPayload | null>(null);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState<string | null>(null);

  async function handleSearch() {
    const term = query.trim();
    if (!term) return;
    setSearching(true);
    setSearchError(null);
    setRelated(null);
    try {
      const payload = await fetchJson<{ query: string; results: ProductMatch[] }>(
        `/api/recommendations/search${buildQuery({ q: term, limit: 8 })}`,
      );
      setMatches(payload.results);
      if (payload.results.length === 1) void handleRelated(payload.results[0].product_id);
    } catch (caught) {
      setSearchError((caught as Error).message);
      setMatches(null);
    } finally {
      setSearching(false);
    }
  }

  async function handleRelated(productId: number) {
    setRelatedLoading(true);
    setRelatedError(null);
    try {
      const payload = await fetchJson<RelatedPayload>(
        `/api/recommendations/related${buildQuery({
          product_id: productId,
          max_products: maxProducts,
          min_pair_count: minPairCount,
          limit: 10,
        })}`,
      );
      setRelated(payload);
    } catch (caught) {
      setRelatedError((caught as Error).message);
      setRelated(null);
    } finally {
      setRelatedLoading(false);
    }
  }

  return (
    <Section
      title="Look up a product"
      subtitle="Search the Instacart catalogue by name or product id, then fetch its strongest co-purchased partners using the same basket matrix."
    >
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="Product name or id"
          value={query}
          onChange={setQuery}
          placeholder="e.g. organic milk, 24852"
          onSubmit={handleSearch}
        />
        <button
          type="button"
          onClick={() => void handleSearch()}
          disabled={searching || !query.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {searching ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <i className="ri-search-line" aria-hidden />}
          Search
        </button>
      </div>

      {searchError ? <div className="mt-4"><ErrorNotice message={searchError} onRetry={() => void handleSearch()} /></div> : null}

      {matches ? (
        matches.length ? (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Matches</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {matches.map((match) => (
                <li key={match.product_id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-sm text-slate-700">
                    <span className="mr-2 font-mono text-xs text-slate-400">{match.product_id}</span>
                    {match.product_name}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRelated(match.product_id)}
                    className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Bought with…
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No products matched “{query}”. Try a shorter fragment.</p>
        )
      ) : null}

      {relatedLoading ? <div className="mt-4"><LoadingState message="Scoring co-purchases for this product…" /></div> : null}
      {relatedError ? <div className="mt-4"><ErrorNotice message={relatedError} /></div> : null}

      {related ? (
        <div className="mt-5">
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-slate-900">{related.product_name ?? `Product ${related.product_id}`}</span>{" "}
            {related.in_sample ? "is in the analysed sample." : "is outside the analysed sample."} {related.message}
          </p>
          <div className="mt-3">
            <DataTable
              dense
              columns={[
                { key: "rank", label: "#", align: "right", render: (row) => row.rank },
                { key: "name", label: "Also bought", render: (row) => <span className="text-slate-800">{row.product_name}</span> },
                { key: "baskets", label: "Shared baskets", align: "right", render: (row) => formatNumber(row.baskets_with_both) },
                { key: "confidence", label: "Confidence", align: "right", render: (row) => formatPercent(row.confidence) },
                { key: "lift", label: "Lift", align: "right", render: (row) => `${formatDecimal(row.lift)}×` },
              ]}
              rows={related.related}
              rowKey={(row) => row.product_id}
              emptyMessage="No co-purchases passed the current thresholds — try lowering the minimum pair count."
            />
          </div>
        </div>
      ) : null}
    </Section>
  );
}
