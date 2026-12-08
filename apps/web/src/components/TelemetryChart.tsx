import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type ChartBucketPoint = {
  time: string;
  gas: number;
  temperature: number;
};

export function TelemetryChart({
  data,
  metric,
  gradientId,
  containerClassName,
  margin,
  tickFontSize = 11,
  minTickGap,
}: {
  data: ChartBucketPoint[];
  metric: "gas" | "temperature";
  gradientId: string;
  containerClassName: string;
  margin: { top: number; right: number; left: number; bottom: number };
  tickFontSize?: number;
  minTickGap?: number;
}) {
  return (
    <div className={containerClassName}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={margin}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--teal)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--teal)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="time"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted)", fontSize: tickFontSize }}
            minTickGap={minTickGap}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted)", fontSize: tickFontSize }}
          />
          <Tooltip
            contentStyle={{
              border: "1px solid var(--line-strong)",
              borderRadius: 10,
              boxShadow: "var(--shadow-md)",
              backgroundColor: "var(--surface)",
              color: "var(--ink)",
              fontSize: 12,
            }}
          />
          <Area
            type="monotone"
            dataKey={metric}
            name={metric === "gas" ? "Gas" : "Temperature (°C)"}
            stroke="var(--teal)"
            strokeWidth={2.2}
            fill={`url(#${gradientId})`}
            activeDot={{ r: 4, fill: "var(--teal)", stroke: "var(--surface)", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
