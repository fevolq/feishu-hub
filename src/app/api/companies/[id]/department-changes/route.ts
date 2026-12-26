import { NextResponse } from "next/server";
import { requireApiAuth } from "@/modules/auth/server/guards";
import { getCompany } from "@/modules/companies/server/repository";
import { getDepartmentHistory } from "@/modules/sync/server/repositories/department-history";
import { parsePositiveIntegerParam } from "@/shared/http/route-params";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if (auth) return auth;

  const { id } = await context.params;
  const companyId = parsePositiveIntegerParam(id);
  if (!companyId) return NextResponse.json({ error: "公司 ID 不正确" }, { status: 400 });
  if (!getCompany(companyId)) {
    return NextResponse.json({ error: "公司不存在" }, { status: 404 });
  }
  return NextResponse.json(await getDepartmentHistory(companyId), {
    headers: { "Cache-Control": "private, no-store" }
  });
}
