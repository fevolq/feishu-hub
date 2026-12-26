import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DepartmentChangesConsole } from "@/modules/organization/ui/DepartmentChangesConsole";
import { UsersConsole } from "@/modules/organization/ui/UsersConsole";
import { AppShell } from "@/shared/ui/shell/AppShell";

vi.mock("next/navigation", () => ({ usePathname: () => "/users" }));

const companies = [{ id: 1, name: "示例公司" }];

describe("dashboard filters on the first server render", () => {
  it("lays out the sidebar beside the employee filters before hydration", () => {
    const html = renderToStaticMarkup(createElement(AppShell, {
      children: createElement(UsersConsole, { companies }),
      headerActions: null
    }));
    expect(html).toContain("arco-layout-has-sider");
    expect(html).toContain("姓名、邮箱、岗位");
  });

  it("renders the history filters while waiting for the first snapshot request", () => {
    const html = renderToStaticMarkup(createElement(DepartmentChangesConsole, { companies, today: "2026-12-26" }));
    expect(html).toContain("2026-09-28");
    expect(html).toContain("2026-12-26");
    expect(html).toContain("上一时间段");
    expect(html).toContain("下一时间段");
    expect(html).toContain("搜索变动前后的部门路径");
    expect(html).toContain("刷新架构变动");
    expect(html).toContain("按变动类型筛选");
  });
});
