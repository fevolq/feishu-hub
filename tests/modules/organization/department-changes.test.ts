import { describe, expect, it } from "vitest";
import { diffDepartments, type DepartmentSnapshot } from "@/modules/organization/domain/department-changes";

const dep = (name: string, parentId: string | null = null, leaderId = "") => ({
  name, parentId, leaderId, leaderName: leaderId || null
});

describe("department changes", () => {
  it("groups simultaneous changes and does not report a moved ancestor's children", () => {
    const before: DepartmentSnapshot = new Map([
      ["a", dep("A")], ["b", dep("B")],
      ["team", dep("Team", "a", "Old")], ["child", dep("Child", "team")]
    ]);
    const after = new Map(before);
    after.set("team", dep("New Team", "b", "New"));
    expect(diffDepartments(before, after)).toEqual([{
      kinds: ["renamed", "moved", "leader"],
      before: { path: "A / Team", leader: "Old" },
      after: { path: "B / New Team", leader: "New" }
    }]);
  });

  it("uses department and leader IDs even when names are identical", () => {
    const before: DepartmentSnapshot = new Map([
      ["a", dep("Same")], ["b", dep("Team", null, "Lee")]
    ]);
    const after: DepartmentSnapshot = new Map([
      ["c", dep("Same")], ["b", { ...dep("Team", null, "Lee"), leaderId: "other" }]
    ]);
    expect(diffDepartments(before, after).map(c => c.kinds)).toEqual([
      ["removed"], ["leader"], ["added"]
    ]);
    expect(diffDepartments(before, before)).toEqual([]);
  });
});
