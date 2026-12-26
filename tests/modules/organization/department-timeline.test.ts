import { describe, expect, it } from "vitest";
import { nearestNode } from "@/modules/organization/ui/DepartmentTimeline";
import { filterTimeline, type TimelineBatch } from "@/modules/organization/ui/useDepartmentChanges";

const latest: TimelineBatch = {
  capturedAt: "2026-08-10T17:00:00Z", time: "2026-08-11 01:00:00", beforeCount: 2, afterCount: 4,
  changes: [
    {
      kinds: ["renamed", "split"],
      before: { path: "Root / Team", leader: "A" }, after: { path: "Root / Team One", leader: "A" },
      related: [{ path: "Root / Two", count: 3 }, { path: "Root / Three", count: 4 }]
    },
    { kinds: ["added"], before: null, after: { path: "Root / Two", leader: "A" } }
  ]
};
const first: TimelineBatch = {
  capturedAt: "2026-08-10T08:00:00Z", time: "2026-08-10 16:00:00", beforeCount: 3, afterCount: 2,
  changes: [{ kinds: ["removed"], before: { path: "Root / Sales", leader: "B" }, after: null }]
};

describe("department timeline", () => {
  it("presents oldest first, keeps only nonempty points and counts each matching record once", () => {
    const data = [latest, first];
    expect(filterTimeline(data, [], "", "all").batches).toEqual([first, latest]);
    const filtered = filterTimeline(data, ["2026-08-11", "2026-08-11"], "", "split");
    expect(filtered.batches.map(b => b.changes)).toEqual([[latest.changes[0]]]);
    expect(filtered.counts).toMatchObject({ all: 2, added: 1, split: 1, renamed: 1, removed: 0 });
    expect(data[0]).toBe(latest);
  });

  it("finds former and related paths and drops nodes with no matches", () => {
    const data = [latest, first];
    expect(filterTimeline(data, [], " SALES ", "all").batches).toEqual([first]);
    expect(filterTimeline(data, [], "three", "split").batches).toHaveLength(1);
    expect(filterTimeline(data, [], "sales", "added").batches).toEqual([]);
  });

  it("snaps to the closest valid point even when dragged outside the rail", () => {
    expect([-10, 0, 49, 50, 120, 199, 305].map(x => nearestNode(x, 200, 3))).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(nearestNode(100, 200, 1)).toBe(0);
    expect(nearestNode(100, 0, 5)).toBe(0);
  });
});
