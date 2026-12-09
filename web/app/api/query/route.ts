import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../lib/auth";
import { getDb } from "../../../lib/db";
import { planNaturalLanguageQuery } from "../../../lib/query-planner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication or database is not configured." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to query your data." }, { status: 401 });
    const body = await request.json();
    const datasetId = String(body.datasetId || "");
    if (!UUID.test(datasetId)) return NextResponse.json({ error: "Select a saved dataset first." }, { status: 400 });
    const question = String(body.question || "").trim();
    if (!question || question.length > 500) return NextResponse.json({ error: "Enter a question of 500 characters or fewer." }, { status: 400 });
    const sql = getDb();
    const datasets: any = await sql`
      SELECT d.id, d.name, d.profile
      FROM pulse_datasets d
      INNER JOIN pulse_workspace_memberships m ON m.workspace_id = d.workspace_id
      WHERE d.id = ${datasetId}::uuid AND m.user_id = ${session.user.id} AND d.status = 'active'
      LIMIT 1
    `;
    const dataset = datasets[0];
    if (!dataset) return NextResponse.json({ error: "Dataset not found in your workspace." }, { status: 404 });
    const profile = dataset.profile || {};
    const plan = planNaturalLanguageQuery(question, profile);
    if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: 422 });
    const metricColumn = plan.metricColumn;
    const dimensionColumn = plan.groupColumn;
    const rows: any = await sql`
      WITH selected_rows AS (
        SELECT item AS record
        FROM pulse_datasets d
        INNER JOIN pulse_workspace_memberships m ON m.workspace_id = d.workspace_id
        INNER JOIN LATERAL (
          SELECT id FROM pulse_dataset_versions
          WHERE dataset_id = d.id
          ORDER BY version_number DESC LIMIT 1
        ) v ON true
        INNER JOIN pulse_dataset_version_data data ON data.dataset_version_id = v.id
        CROSS JOIN LATERAL jsonb_array_elements(data.records) item
        WHERE d.id = ${datasetId}::uuid AND m.user_id = ${session.user.id} AND d.status = 'active'
      ), parsed_rows AS (
        SELECT record,
          NULLIF(regexp_replace(COALESCE(record ->> ${metricColumn}, ''), '[^0-9.-]', '', 'g'), '')::numeric AS numeric_value
        FROM selected_rows
      )
      SELECT COALESCE(record ->> ${dimensionColumn}, 'All records') AS group_name,
        CASE WHEN ${plan.aggregation} = 'count' THEN COUNT(*)::numeric
             WHEN ${plan.aggregation} = 'avg' THEN AVG(numeric_value)
             ELSE COALESCE(SUM(numeric_value), 0) END AS value,
        COUNT(*)::int AS records
      FROM parsed_rows
      GROUP BY 1
      ORDER BY value DESC
      LIMIT ${plan.limit}
    `;
    return NextResponse.json({
      dataset: dataset.name,
      question: plan.question,
      plan: { aggregation: plan.aggregation, metricColumn, groupColumn: dimensionColumn, limit: plan.limit, label: plan.label },
      sqlPreview: plan.sqlPreview,
      results: rows.map((row: any) => ({ group: row.group_name, value: Number(row.value || 0), records: Number(row.records || 0) })),
      readOnly: true,
      note: "Ivy translated a supported question into a parameterized, read-only query. Only detected fields and the selected saved dataset were used."
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The query could not be completed." }, { status: 500 });
  }
}
