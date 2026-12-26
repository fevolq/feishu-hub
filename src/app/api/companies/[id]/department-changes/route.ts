import { NextResponse } from "next/server";
import { requireApiAuth } from "@/modules/auth/server/guards";
import { getCompany } from "@/modules/companies/server/repository";
import { HISTORY_DAYS, parseHistoryRange } from "@/modules/organization/domain/department-history-range";
import { getDepartmentHistory } from "@/modules/sync/server/repositories/department-history";
import { parsePositiveIntegerParam } from "@/shared/http/route-params";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if (auth) return auth;

  const { id } = await context.params;
  const companyId = parsePositiveIntegerParam(id);
  if (!companyId) return NextResponse.json({ error: "公司 ID 不正确" }, { status: 400 });
  if (!getCompany(companyId)) {
    return NextResponse.json({ error: "公司不存在" }, { status: 404 });
  }
  const range = parseHistoryRange(new URL(request.url).searchParams);
  if (!range) {
    return NextResponse.json({ error: `请提供有效的起止日期，每次最多查询 ${HISTORY_DAYS} 天` }, { status: 400 });
  }
  return NextResponse.json(await getDepartmentHistory(companyId, range, request.signal), {
    headers: { "Cache-Control": "private, no-store" }
  });
}
