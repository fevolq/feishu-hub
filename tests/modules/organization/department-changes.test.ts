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

  it("marks a renamed source only when multiple new teams receive most of its members", () => {
    const team = (name: string, ids: string[]) => ({ ...dep(name), memberIds: new Set(ids) });
    const before: DepartmentSnapshot = new Map([["ops", team("Ops", ["1", "2", "3", "4", "5", "6"])]]);
    const after: DepartmentSnapshot = new Map([
      ["ops", team("Ops 1", ["1", "2"])],
      ["new2", team("Ops 2", ["3", "4"])],
      ["new3", team("Ops 3", ["5", "6"])]
    ]);
    expect(diffDepartments(before, after)[0]).toMatchObject({
      kinds: ["renamed", "split"],
      related: [{ path: "Ops 2", count: 2 }, { path: "Ops 3", count: 2 }]
    });
    before.set("ops", team("Ops", ["1", "2", "3", "4", "5", "6", "7", "8"]));
    expect(diffDepartments(before, after)[0].kinds).toEqual(["renamed"]);
    before.set("ops", team("Ops", ["3", "4", "5", "6"]));
    after.set("new2", team("Ops 2", ["3", "4", "9", "10"]));
    expect(diffDepartments(before, after)[0].kinds).toEqual(["renamed"]);
  });
});
