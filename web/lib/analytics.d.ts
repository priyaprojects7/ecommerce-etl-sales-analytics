export type PulseChartConfig = {
  chartType: string;
  groupByField?: string;
  groupBy?: string;
  valueField?: string | null;
  aggregation?: "sum" | "average" | "count" | "min" | "max";
  scatterXField?: string;
  scatterYField?: string;
  dateField?: string;
  productName?: string;
};
export function parseNumericValue(value: unknown): number | null;
export function buildGeneratedChartData(chart: PulseChartConfig, rows: Array<{id?: string; date?: Date; product?: string; sales?: number; raw?: Record<string, unknown>}>): Array<{name: string; value?: number; x?: number; y?: number; records?: number; sortKey?: number}>;
