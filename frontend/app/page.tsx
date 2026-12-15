"use client";

import Link from "next/link";
import { useAnalysis } from "@/lib/useAnalysis";
import type { DatasetStatusPayload } from "@/lib/types";
import { MODULES } from "@/lib/modules";
import { Badge, ErrorNotice, LoadingState, MetricCard, PageIntro, Section } from "@/components/ui";
import { formatNumber } from "@/lib/format";

export default function OverviewPage() {
  const { data, loading, error, run } = useAnalysis<DatasetStatusPayload>("/api/datasets/status", {});

  const readyCount = data?.datasets.filter((item) => item.ready).length ?? 0;
  const fileCount = data?.datasets.reduce((total, item) => total + item.files.length, 0) ?? 0;
  const missingCount =
    data?.datasets.reduce(
      (total, item) => total + item.files.filter((file) => !file.exists || !file.columns_ok).length,
      0,
    ) ?? 0;

  return (
    <>
      <PageIntro
        eyebrow="Local analytics platform"
        title="E-Commerce Customer Behaviour Intelligence"
        description="Five statistical modules run against the four Kaggle datasets in this repository — nothing is uploaded anywhere. Every number on the module pages is computed live by the local FastAPI service, including confidence intervals, hypothesis tests and model diagnostics."
      >
        <div className="mt-5 flex flex-wrap gap-2">
          {data ? (
            data.all_ready ? (
              <Badge tone="emerald">
                <i className="ri-checkbox-circle-line mr-1" aria-hidden /> All datasets ready
              </Badge>
            ) : (
              <Badge tone="rose">
                <i className="ri-error-warning-line mr-1" aria-hidden /> Dataset problems detected
              </Badge>
            )
          ) : null}
          <Badge tone="indigo">FastAPI · scikit-learn · pandas</Badge>
          <Badge tone="indigo">Next.js · TypeScript · Recharts</Badge>
        </div>
      </PageIntro>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Datasets ready" value={`${readyCount}/4`} hint="Validated CSV headers in Datasets/" />
          <MetricCard label="Files inspected" value={formatNumber(fileCount)} hint="Expected files per dataset folder" />
          <MetricCard
            label="Issues"
            value={formatNumber(missingCount)}
            tone={missingCount ? "bad" : "good"}
            hint={missingCount ? "Missing files or columns" : "Headers and files look correct"}
          />
          <MetricCard label="Analysis modules" value="5" hint="Behaviour · recs · carts · churn · prediction" />
        </div>

        <Section
          title="Dataset readiness"
          subtitle="Each module validates the exact files and columns it needs before running, so failures are explicit rather than silent."
          action={
            <button
              type="button"
              onClick={() => void run()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <i className="ri-refresh-line" aria-hidden /> Re-check
            </button>
          }
        >
          {loading ? <LoadingState message="Checking dataset folders…" /> : null}
          {error ? <ErrorNotice message={error} onRetry={() => void run()} /> : null}
          {data ? (
            <div className="grid gap-4 md:grid-cols-2">
              {data.datasets.map((dataset) => (
                <div key={dataset.key} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{dataset.label}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {dataset.kaggle} · used by {dataset.used_by.join(", ")}
                      </p>
                    </div>
                    <Badge tone={dataset.ready ? "emerald" : "rose"}>{dataset.ready ? "Ready" : "Not ready"}</Badge>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {dataset.files.map((file) => (
                      <li key={file.file} className="flex items-start justify-between gap-3 text-xs">
                        <span className="font-mono text-slate-600">{file.file}</span>
                        <span className={file.exists && file.columns_ok ? "text-emerald-600" : "text-rose-600"}>
                          {file.exists
                            ? file.columns_ok
                              ? `${file.size_mb ?? "?"} MB`
                              : `missing: ${file.missing_columns.join(", ")}`
                            : "file not found"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
          {data ? (
            <p className="mt-4 text-xs text-slate-500">
              Looking inside <span className="font-mono">{data.data_dir}</span>
            </p>
          ) : null}
        </Section>

        <Section
          title="Analysis modules"
          subtitle="Open a module to run it with your own parameters and see the charts, tests and plain-English interpretation."
        >
          <div className="grid gap-4 lg:grid-cols-2">
            {MODULES.map((module) => (
              <Link
                key={module.href}
                href={module.href}
                className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-[0.2em] text-indigo-500">{module.number}</span>
                  <i className="ri-arrow-right-up-line text-slate-300 transition group-hover:text-indigo-500" aria-hidden />
                </div>
                <h3 className="mt-2 text-base font-semibold text-slate-900">{module.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{module.question}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {module.techniques.map((technique) => (
                    <span key={technique} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {technique}
                    </span>
                  ))}
                </div>
                <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500">{module.datasets}</p>
              </Link>
            ))}
          </div>
        </Section>

        <Section
          title="How the pieces fit together"
          subtitle="The frontend never touches the CSVs directly — it only calls the local API, which loads and caches one dataset per process."
        >
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                icon: "ri-database-2-line",
                title: "1 · Datasets stay in Datasets/",
                body: "pandas reads the original Kaggle CSV/XLSX files in place. No copy, no upload, no database to seed.",
              },
              {
                icon: "ri-bar-chart-box-line",
                title: "2 · FastAPI computes the statistics",
                body: "Each endpoint returns a self-describing payload: parameters, metrics, tables, charts, methods and limitations.",
              },
              {
                icon: "ri-dashboard-3-line",
                title: "3 · Next.js renders the evidence",
                body: "Pages let you change parameters, re-run a module and read the interpretation next to the numbers.",
              },
            ].map((item) => (
              <div key={item.title} className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                <i className={`${item.icon} text-xl text-indigo-600`} aria-hidden />
                <p className="mt-2 text-sm font-semibold text-slate-900">{item.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">{item.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-900 p-4 text-xs text-slate-200">
            <p className="mb-2 font-semibold text-white">Run both services</p>
            <pre className="overflow-x-auto leading-6">{`# terminal 1
cd backend
python -m uvicorn app.main:app --port 8000

# terminal 2
cd frontend
npm run dev`}</pre>
          </div>
        </Section>
      </div>
    </>
  );
}

