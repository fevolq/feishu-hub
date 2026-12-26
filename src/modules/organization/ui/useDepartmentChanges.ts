"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDateTime } from "@/shared/lib/datetime";
import { readApiJson } from "@/shared/ui/api-client";
import type { ChangeKind, DepartmentChangeBatch, DepartmentHistory } from "../domain/department-changes";

export const changeLabels = {
  added: "新增", removed: "消失", renamed: "更名", moved: "上级调整", leader: "负责人变更",
  merged: "疑似合并", split: "疑似拆分"
} satisfies Record<ChangeKind, string>;
export const kinds = Object.keys(changeLabels) as ChangeKind[];
export type TimelineBatch = DepartmentChangeBatch & { time: string };

export function filterTimeline(dated: TimelineBatch[], range: string[], query: string, kind: ChangeKind | "all") {
  const counts = { all: 0, added: 0, removed: 0, renamed: 0, moved: 0, leader: 0, merged: 0, split: 0 };
  const keyword = query.trim().toLowerCase();
  const batches = dated.flatMap(batch => {
    const date = batch.time.slice(0, 10);
    if (range.length === 2 && (date < range[0] || date > range[1])) return [];
    const changes = batch.changes.filter(change => {
      if (keyword && ![change.before, change.after, ...(change.related ?? [])]
        .some(side => side?.path.toLowerCase().includes(keyword))) return false;
      counts.all++;
      for (const type of change.kinds) counts[type]++;
      return kind === "all" || change.kinds.includes(kind);
    });
    return changes.length ? [{ ...batch, changes }] : [];
  });
  // The API lists newest first. The timeline progresses from left to right.
  return { batches: batches.reverse(), counts };
}

export function useDepartmentChanges(companyId: number) {
  const [history, setHistory] = useState<DepartmentHistory>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<string[]>([]);
  const [kind, setKind] = useState<ChangeKind | "all">("all");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setLoading(true);
    fetch(`/api/companies/${companyId}/department-changes`, { signal: controller.signal })
      .then(response => readApiJson<DepartmentHistory>(response, "加载架构变动失败"))
      .then(data => {
        if (!controller.signal.aborted) setHistory(data);
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(error.message || "加载架构变动失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, revision]);

  const dated = useMemo(() => history?.batches.map(batch => ({
    ...batch, time: formatDateTime(batch.capturedAt)
  })) ?? [], [history]);
  const { batches, counts } = useMemo(() => filterTimeline(dated, range, query, kind), [dated, range, query, kind]);

  return {
    history, loading, error, batches, counts, query, setQuery, range, setRange, kind, setKind,
    refresh: () => setRevision(value => value + 1)
  };
}
