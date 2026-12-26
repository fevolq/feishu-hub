"use client";

import { Button, DatePicker, Empty, Input, Select, Spin } from "@arco-design/web-react";
import { IconRefresh, IconSearch } from "@arco-design/web-react/icon";
import { useRef, useState } from "react";
import type { CompanyOption } from "../contracts";
import { DepartmentTimeline } from "./DepartmentTimeline";
import { DepartmentChangeDetails } from "./DepartmentChangeDetails";
import { changeLabels, kinds, useDepartmentChanges, type TimelineBatch } from "./useDepartmentChanges";
import styles from "./DepartmentChanges.module.css";

function HistoryResults({ batches }: { batches: TimelineBatch[] }) {
  const [selectedAt, setSelectedAt] = useState<string>();
  const [viewportTop, setViewportTop] = useState<number>();
  const results = useRef<HTMLDivElement>(null);
  const selected = batches.findIndex(batch => batch.capturedAt === selectedAt);
  const index = selected < 0 ? batches.length - 1 : selected;
  const active = batches[index];

  function select(next: number) {
    setSelectedAt(batches[next].capturedAt);
    // A shorter comparison must not shrink the document out from under a drag.
    const element = results.current!;
    const stickyTop = parseFloat(getComputedStyle(element).scrollMarginTop);
    const top = element.getBoundingClientRect().top;
    setViewportTop(window.scrollY ? Math.max(stickyTop, top) : undefined);
    if (top < stickyTop) element.scrollIntoView({ block: "start" });
  }

  return (
    <div ref={results} className={styles.results}
      style={{ minHeight: viewportTop === undefined ? undefined : `calc(100dvh - ${viewportTop}px - var(--bottom-space))` }}>
      <DepartmentTimeline batches={batches} index={index} onSelect={select} />
      <DepartmentChangeDetails key={active.capturedAt} batch={active} />
    </div>
  );
}

function History({ companyId, companies, onSwitch }: {
  companyId: number;
  companies: CompanyOption[];
  onSwitch: (id: number) => void;
}) {
  const c = useDepartmentChanges(companyId);
  const { history, batches } = c;

  return (
    <div className={styles.page}>
      <div className={`work-surface ${styles.surface}`}>
        <div className={styles.tools}>
          <Select className={styles.company} placeholder="公司主体" value={companyId} onChange={onSwitch}
            options={companies.map(company => ({ label: company.name, value: company.id }))} />
          <DatePicker.RangePicker
            className={styles.range}
            value={c.range}
            onChange={dates => c.setRange(dates || [])}
            allowClear
          />
          <Input className={styles.search} prefix={<IconSearch />} allowClear
            placeholder="搜索变动前后的部门路径" value={c.query} onChange={c.setQuery} />
          <Button aria-label="刷新架构变动" icon={<IconRefresh />} loading={c.loading} onClick={c.refresh} />
        </div>
        <div className={styles.filters} role="group" aria-label="按变动类型筛选" aria-busy={c.loading}>
          {(["all", ...kinds] as const).map(kind => (
            <button key={kind} type="button" data-kind={kind}
              aria-pressed={kind === c.kind} onClick={() => c.setKind(kind)}>
              {kind === "all" ? "全部记录" : changeLabels[kind]} <strong>{history ? c.counts[kind] : "–"}</strong>
            </button>
          ))}
        </div>
      </div>
      {c.error && (
        <div role="alert">
          {c.error}{history && "，当前显示上次加载的记录"} <Button onClick={c.refresh}>重试</Button>
        </div>
      )}
      {history && history.skipped > 0 && (
        <div role="alert">已跳过 {history.skipped} 份异常快照，期间的变动可能不完整。</div>
      )}
      {!history && c.loading && (
        <div className={styles.state} role="status"><Spin /> 正在对比部门快照…</div>
      )}
      {history && (batches.length ? <HistoryResults batches={batches} /> : (
        <div className={`work-surface ${styles.state}`}>
          <Empty description={
            !history.snapshotCount ? "暂无可用的组织快照" :
            history.snapshotCount === 1 ? "已有首份快照，下次成功同步后即可对比" :
            !history.batches.length ? "暂未发现架构变动" : "没有符合条件的架构变动"
          } />
          {history.batches.length > 0 && (
            <Button onClick={() => { c.setQuery(""); c.setRange([]); c.setKind("all"); }}>清空筛选</Button>
          )}
        </div>
      ))}
    </div>
  );
}

export function DepartmentChangesConsole({ companies }: { companies: CompanyOption[] }) {
  const [companyId, setCompanyId] = useState(companies[0]?.id);
  if (!companyId) return <div className="work-surface"><Empty description="请先添加公司主体" /></div>;
  return <History key={companyId} companyId={companyId} companies={companies} onSwitch={setCompanyId} />;
}
