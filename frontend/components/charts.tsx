"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const PALETTE = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#f43f5e",
  "#8b5cf6",
  "#14b8a6",
  "#64748b",
];

export type ChartRow = Record<string, string | number>;

const axisStyle = { fontSize: 11, fill: "#64748b" } as const;
const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #e2e8f0",
  fontSize: 12,
  boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
} as const;

function Frame({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children as ReactNode}
      </ResponsiveContainer>
    </div>
  );
}

/** Vertical or horizontal bars for a single measure. */
export function CategoryBar({
  data,
  labelKey,
  valueKey,
  height = 280,
  horizontal = false,
  color = PALETTE[0],
  valueFormatter = (value: number) => value.toLocaleString("en-GB"),
  colorByIndex = false,
  labelWidth = 150,
}: {
  data: ChartRow[];
  labelKey: string;
  valueKey: string;
  height?: number;
  horizontal?: boolean;
  color?: string;
  valueFormatter?: (value: number) => string;
  colorByIndex?: boolean;
  labelWidth?: number;
}) {
  if (!data.length) return <p className="text-sm text-slate-500">No data for this chart.</p>;
  return (
    <Frame height={height}>
      <BarChart
        data={data}
        layout={horizontal ? "vertical" : "horizontal"}
        margin={{ top: 8, right: 24, bottom: horizontal ? 8 : 32, left: horizontal ? 8 : 8 }}
      >
        <CartesianGrid stroke="#eef2f7" horizontal={!horizontal} vertical={horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" tick={axisStyle} tickFormatter={(value: number) => valueFormatter(value)} />
            <YAxis type="category" dataKey={labelKey} tick={axisStyle} width={labelWidth} interval={0} />
          </>
        ) : (
          <>
            <XAxis
              dataKey={labelKey}
              tick={axisStyle}
              interval={0}
              angle={-20}
              textAnchor="end"
              height={56}
            />
            <YAxis tick={axisStyle} tickFormatter={(value: number) => valueFormatter(value)} width={64} />
          </>
        )}
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(value: unknown) => valueFormatter(Number(value))}
          cursor={{ fill: "rgba(79, 70, 229, 0.06)" }}
        />
        <Bar dataKey={valueKey} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={horizontal ? 22 : 44}>
          {data.map((_, index) => (
            <Cell key={index} fill={colorByIndex ? PALETTE[index % PALETTE.length] : color} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

/** One or more line series across an ordered axis. */
export function MultiLine({
  data,
  xKey,
  series,
  height = 300,
  yFormatter = (value: number) => value.toLocaleString("en-GB"),
  yDomain,
  showLegend = true,
  showDots = false,
}: {
  data: ChartRow[];
  xKey: string;
  series: { key: string; label: string; color?: string }[];
  height?: number;
  yFormatter?: (value: number) => string;
  yDomain?: [number | "auto", number | "auto"];
  showLegend?: boolean;
  showDots?: boolean;
}) {
  if (!data.length) return <p className="text-sm text-slate-500">No data for this chart.</p>;
  return (
    <Frame height={height}>
      <LineChart data={data} margin={{ top: 8, right: 24, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="#eef2f7" vertical={false} />
        <XAxis dataKey={xKey} tick={axisStyle} interval="preserveStartEnd" minTickGap={16} />
        <YAxis tick={axisStyle} tickFormatter={(value: number) => yFormatter(value)} width={64} domain={yDomain ?? ["auto", "auto"]} />
        <Tooltip contentStyle={tooltipStyle} formatter={(value: unknown) => yFormatter(Number(value))} />
        {showLegend ? <Legend wrapperStyle={{ fontSize: 12 }} /> : null}
        {series.map((item, index) => (
          <Line
            key={item.key}
            type="monotone"
            dataKey={item.key}
            name={item.label}
            stroke={item.color ?? PALETTE[index % PALETTE.length]}
            strokeWidth={2}
            dot={showDots ? { r: 2.5 } : false}
            activeDot={{ r: 4 }}
          />
        ))}
      </LineChart>
    </Frame>
  );
}

/** Stacked columns for composition over time (new vs returning customers, etc.). */
export function StackedColumns({
  data,
  xKey,
  series,
  height = 300,
}: {
  data: ChartRow[];
  xKey: string;
  series: { key: string; label: string; color?: string }[];
  height?: number;
}) {
  if (!data.length) return <p className="text-sm text-slate-500">No data for this chart.</p>;
  return (
    <Frame height={height}>
      <BarChart data={data} margin={{ top: 8, right: 24, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="#eef2f7" vertical={false} />
        <XAxis dataKey={xKey} tick={axisStyle} interval="preserveStartEnd" minTickGap={12} />
        <YAxis tick={axisStyle} width={64} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(79, 70, 229, 0.06)" }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {series.map((item, index) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            stackId="stack"
            fill={item.color ?? PALETTE[index % PALETTE.length]}
            maxBarSize={36}
          />
        ))}
      </BarChart>
    </Frame>
  );
}

/** Signed horizontal bars (correlations, model coefficients). */
export function SignedBar({
  data,
  labelKey,
  valueKey,
  height = 320,
  labelWidth = 220,
  positiveColor = "#4f46e5",
  negativeColor = "#f43f5e",
  valueFormatter = (value: number) => value.toFixed(2),
}: {
  data: ChartRow[];
  labelKey: string;
  valueKey: string;
  height?: number;
  labelWidth?: number;
  positiveColor?: string;
  negativeColor?: string;
  valueFormatter?: (value: number) => string;
}) {
  if (!data.length) return <p className="text-sm text-slate-500">No data for this chart.</p>;
  return (
    <Frame height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 32, bottom: 8, left: 8 }}>
        <CartesianGrid stroke="#eef2f7" horizontal={false} />
        <XAxis type="number" tick={axisStyle} tickFormatter={(value: number) => valueFormatter(value)} />
        <YAxis type="category" dataKey={labelKey} tick={axisStyle} width={labelWidth} interval={0} />
        <Tooltip contentStyle={tooltipStyle} formatter={(value: unknown) => valueFormatter(Number(value))} />
        <ReferenceLine x={0} stroke="#94a3b8" />
        <Bar dataKey={valueKey} maxBarSize={18} radius={2}>
          {data.map((row, index) => (
            <Cell key={index} fill={Number(row[valueKey]) >= 0 ? positiveColor : negativeColor} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

/** ROC curve with the 45° no-skill diagonal. */
export function RocChart({ points, height = 320 }: { points: { false_positive_rate: number; true_positive_rate: number }[]; height?: number }) {
  if (!points.length) return <p className="text-sm text-slate-500">No ROC points returned.</p>;
  return (
    <Frame height={height}>
      <LineChart data={points} margin={{ top: 8, right: 24, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="#eef2f7" />
        <XAxis
          type="number"
          dataKey="false_positive_rate"
          domain={[0, 1]}
          tick={axisStyle}
          tickFormatter={(value: number) => value.toFixed(1)}
          label={{ value: "False positive rate", position: "insideBottom", offset: -2, fontSize: 11, fill: "#64748b" }}
        />
        <YAxis
          type="number"
          domain={[0, 1]}
          tick={axisStyle}
          tickFormatter={(value: number) => value.toFixed(1)}
          width={48}
          label={{ value: "True positive rate", angle: -90, position: "insideLeft", fontSize: 11, fill: "#64748b" }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(value: unknown) => Number(value).toFixed(3)}
          labelFormatter={(label: unknown) => `FPR ${Number(label).toFixed(2)}`}
        />
        <Line
          type="linear"
          dataKey="true_positive_rate"
          name="Model"
          stroke={PALETTE[0]}
          strokeWidth={2.5}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </Frame>
  );
}

/** Predicted vs observed purchase rate, with a perfect-calibration diagonal. */
export function CalibrationChart({
  points,
  height = 300,
}: {
  points: { predicted: number; observed: number }[];
  height?: number;
}) {
  if (!points.length) return <p className="text-sm text-slate-500">No calibration bins returned.</p>;
  const diagonal = [
    { predicted: 0, observed: 0 },
    { predicted: 1, observed: 1 },
  ];
  return (
    <Frame height={height}>
      <ScatterChart margin={{ top: 8, right: 24, bottom: 16, left: 0 }}>
        <CartesianGrid stroke="#eef2f7" />
        <XAxis
          type="number"
          dataKey="predicted"
          domain={[0, 1]}
          tick={axisStyle}
          tickFormatter={(value: number) => value.toFixed(1)}
          label={{ value: "Predicted purchase probability", position: "insideBottom", offset: -8, fontSize: 11, fill: "#64748b" }}
        />
        <YAxis
          type="number"
          dataKey="observed"
          domain={[0, 1]}
          tick={axisStyle}
          tickFormatter={(value: number) => value.toFixed(1)}
          width={48}
          label={{ value: "Observed rate", angle: -90, position: "insideLeft", fontSize: 11, fill: "#64748b" }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(value: unknown) => Number(value).toFixed(3)}
          labelFormatter={() => "Bin"}
        />
        <Scatter name="Observed" data={points} fill={PALETTE[1]} line={{ stroke: PALETTE[1] }} shape="circle" />
        <Scatter name="Perfect calibration" data={diagonal} fill="transparent" line={{ stroke: "#cbd5e1", strokeDasharray: "4 4" }} shape="cross" legendType="none" />
      </ScatterChart>
    </Frame>
  );
}

