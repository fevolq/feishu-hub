import { describe, expect, it } from "vitest";
import { nearestNode } from "@/modules/organization/ui/DepartmentTimeline";
import { filterTimeline, type TimelineBatch } from "@/modules/organization/ui/useDepartmentChanges";
import { historyPage, recentHistoryRange } from "@/modules/organization/domain/department-history-range";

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
    expect(filterTimeline(data, "", "all").batches).toEqual([first, latest]);
    const filtered = filterTimeline([latest], "", "split");
    expect(filtered.batches.map(b => b.changes)).toEqual([[latest.changes[0]]]);
    expect(filtered.counts).toMatchObject({ all: 2, added: 1, split: 1, renamed: 1, removed: 0 });
    expect(data[0]).toBe(latest);
  });

  it("finds former and related paths and drops nodes with no matches", () => {
    const data = [latest, first];
    expect(filterTimeline(data, " SALES ", "all").batches).toEqual([first]);
    expect(filterTimeline(data, "three", "split").batches).toHaveLength(1);
    expect(filterTimeline(data, "sales", "added").batches).toEqual([]);
  });

  it("steps across contiguous 90-day periods and handles leap days", () => {
    const today = "2024-03-30";
    const recent = recentHistoryRange(today);
    expect(recent).toEqual(["2024-01-01", today]);
    expect(historyPage(recent, 1, today)).toMatchObject({ start: "2023-10-03", end: "2023-12-31" });
    expect(historyPage(["2024-03-22", "2024-03-28"], -1, today))
      .toMatchObject({ start: "2024-03-29", end: today });
  });

  it("pages long selections from the end without overlapping or skipping dates", () => {
    const page = (number: number) => historyPage(["2026-01-01", "2026-04-01"], number, "2026-04-01");
    expect(page(0)).toEqual({ start: "2026-01-02", end: "2026-04-01", pages: 2 });
    expect(page(1)).toEqual({ start: "2026-01-01", end: "2026-01-01", pages: 2 });
    expect(historyPage(["2026-01-01", "2026-03-31"], 0, "2026-04-01").pages).toBe(1);
  });

  it("snaps to the closest valid point even when dragged outside the rail", () => {
    expect([-10, 0, 49, 50, 120, 199, 305].map(x => nearestNode(x, 200, 3))).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(nearestNode(100, 200, 1)).toBe(0);
    expect(nearestNode(100, 0, 5)).toBe(0);
  });
});
