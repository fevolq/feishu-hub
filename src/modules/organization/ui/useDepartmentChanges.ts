"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDateTime } from "@/shared/lib/datetime";
import { readApiJson } from "@/shared/ui/api-client";
import type { ChangeKind, DepartmentChangeBatch, DepartmentHistory } from "../domain/department-changes";
import {
  historyPage, recentHistoryRange, todayInBeijing, type HistoryRange
} from "../domain/department-history-range";

export const changeLabels = {
  added: "新增", removed: "消失", renamed: "更名", moved: "上级调整", leader: "负责人变更",
  merged: "疑似合并", split: "疑似拆分"
} satisfies Record<ChangeKind, string>;
export const kinds = Object.keys(changeLabels) as ChangeKind[];
export type TimelineBatch = DepartmentChangeBatch & { time: string };

export function filterTimeline(dated: TimelineBatch[], query: string, kind: ChangeKind | "all") {
  const counts = { all: 0, added: 0, removed: 0, renamed: 0, moved: 0, leader: 0, merged: 0, split: 0 };
  const keyword = query.trim().toLowerCase();
  const batches = dated.flatMap(batch => {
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

type LoadState = { url: string; history?: DepartmentHistory; loading: boolean; error?: string };

export function useDepartmentChanges(companyId: number, initialToday: string) {
  const [result, setResult] = useState<LoadState>();
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [today, setToday] = useState(initialToday);
  const [selection, setSelection] = useState<HistoryRange>();
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState<ChangeKind | "all">("all");
  const range = selection ?? recentHistoryRange(today);
  const { start, end, pages } = historyPage(range, page, today);
  const url = `/api/companies/${companyId}/department-changes?start=${start}&end=${end}`;
  const current = result?.url === url ? result : undefined;
  const history = current?.history;

  useEffect(() => {
    const controller = new AbortController();
    // Only keep stale data during a refresh of the exact same window.
    setResult(last => ({ url, loading: true, history: last?.url === url ? last.history : undefined }));
    fetch(url, { signal: controller.signal })
      .then(response => readApiJson<DepartmentHistory>(response, "加载架构变动失败"))
      .then(data => {
        if (!controller.signal.aborted) setResult({ url, history: data, loading: false });
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setResult(last => ({ url, history: last?.history, loading: false, error: error.message || "加载架构变动失败" }));
        }
      });
    return () => controller.abort();
  }, [url, revision]);

  const dated = useMemo(() => history?.batches.map(batch => ({
    ...batch, time: formatDateTime(batch.capturedAt)
  })) ?? [], [history]);
  const { batches, counts } = useMemo(() => filterTimeline(dated, query, kind), [dated, query, kind]);

  function selectRange(dates?: string[]) {
    setSelection(dates?.length === 2 ? [dates[0], dates[1]] : undefined);
    setPage(0);
  }

  function movePeriod(direction: -1 | 1) {
    setPage(page - direction);
  }

  function refresh() {
    setToday(todayInBeijing());
    setRevision(value => value + 1);
  }

  return {
    history, loading: current?.loading ?? true, error: current?.error, batches, counts, query, setQuery, kind, setKind,
    today, range: pages > 1 ? range : [start, end], selectRange, movePeriod, start, end, pages, page, refresh,
    canGoBack: pages > 1 ? page < pages - 1 : history?.hasEarlier === true,
    canGoForward: pages > 1 ? page > 0 : end < today
  };
}
