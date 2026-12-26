import { listCompanies } from "@/modules/companies/server/repository";
import { DepartmentChangesConsole } from "@/modules/organization/ui/DepartmentChangesConsole";

export default function DepartmentChangesPage() {
  return <DepartmentChangesConsole companies={listCompanies().map(({ id, name }) => ({ id, name }))} />;
}
