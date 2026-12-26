"use client";

import { Button, DatePicker, Empty, Input, Select, Spin } from "@arco-design/web-react";
import { IconLeft, IconRefresh, IconRight, IconSearch } from "@arco-design/web-react/icon";
import dayjs from "dayjs";
import { useRef, useState } from "react";
import type { CompanyOption } from "../contracts";
import { HISTORY_DAYS } from "../domain/department-history-range";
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

function History({ companyId, companies, today, onSwitch }: {
  companyId: number;
  companies: CompanyOption[];
  today: string;
  onSwitch: (id: number) => void;
}) {
  const c = useDepartmentChanges(companyId, today);
  const { history, batches } = c;

  return (
    <div className={styles.page}>
      <div className={`work-surface ${styles.surface}`}>
        <div className={styles.tools}>
          <Select className={styles.company} placeholder="公司主体" value={companyId} onChange={onSwitch}
            options={companies.map(company => ({ label: company.name, value: company.id }))} />
          <div className={styles.period} role="group" aria-label="查询时间段">
            <Button aria-label="上一时间段" title="上一时间段" icon={<IconLeft />}
              disabled={!c.canGoBack} onClick={() => c.movePeriod(-1)} />
            <DatePicker.RangePicker
              className={styles.range}
              triggerProps={{ className: styles.calendar }}
              value={c.range}
              onChange={c.selectRange}
              disabledDate={date => date.format("YYYY-MM-DD") > c.today}
              shortcuts={[7, 30, HISTORY_DAYS].map(days => ({
                text: `近 ${days} 天`,
                value: () => [dayjs(c.today).subtract(days - 1, "day"), dayjs(c.today)]
              }))}
              allowClear
            />
            <Button aria-label="下一时间段" title="下一时间段" icon={<IconRight />}
              disabled={!c.canGoForward} onClick={() => c.movePeriod(1)} />
          </div>
          <Input className={styles.search} prefix={<IconSearch />} allowClear
            placeholder="搜索变动前后的部门路径" value={c.query} onChange={c.setQuery} />
          <Button aria-label="刷新架构变动" icon={<IconRefresh />} loading={c.loading} onClick={c.refresh} />
        </div>
        {c.pages > 1 && (
          <div className={styles.periodSummary} role="status">
            当前显示 {c.start} 至 {c.end}　·　第 {c.pages - c.page} / {c.pages} 段
          </div>
        )}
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
            !history.snapshotCount ? "该时间段内暂无可用的组织快照" :
            history.snapshotCount === 1 && !history.hasEarlier ? "已有首份快照，下次成功同步后即可对比" :
            !history.batches.length ? "该时间段内没有架构变动" : "没有符合条件的架构变动"
          } />
          {history.batches.length > 0 && (
            <Button onClick={() => { c.setQuery(""); c.setKind("all"); }}>清空筛选</Button>
          )}
        </div>
      ))}
    </div>
  );
}

export function DepartmentChangesConsole({ companies, today }: { companies: CompanyOption[]; today: string }) {
  const [companyId, setCompanyId] = useState(companies[0]?.id);
  if (!companyId) return <div className="work-surface"><Empty description="请先添加公司主体" /></div>;
  return <History key={companyId} companyId={companyId} companies={companies} today={today} onSwitch={setCompanyId} />;
}
