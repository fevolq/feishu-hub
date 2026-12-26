import { listCompanies } from "@/modules/companies/server/repository";
import { todayInBeijing } from "@/modules/organization/domain/department-history-range";
import { DepartmentChangesConsole } from "@/modules/organization/ui/DepartmentChangesConsole";

export default function DepartmentChangesPage() {
  const companies = listCompanies().map(({ id, name }) => ({ id, name }));
  return <DepartmentChangesConsole companies={companies} today={todayInBeijing()} />;
}
