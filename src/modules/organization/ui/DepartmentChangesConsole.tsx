"use client";

import { Button, DatePicker, Empty, Input, Select, Spin, Tag } from "@arco-design/web-react";
import { IconRefresh, IconSearch } from "@arco-design/web-react/icon";
import { useState } from "react";
import { formatDateTime } from "@/shared/lib/datetime";
import type { CompanyOption } from "../contracts";
import type { DepartmentChange, DepartmentHistory } from "../domain/department-changes";
import { changeLabels, kinds, useDepartmentChanges } from "./useDepartmentChanges";
import styles from "./DepartmentChanges.module.css";

const colors = {
  added: "green", removed: "red", renamed: "orange", moved: "blue", leader: "purple"
};

function ChangeRow({ change }: { change: DepartmentChange }) {
  const { before, after, kinds } = change;
  const changedLeader = kinds.includes("leader");
  return (
    <div className={styles.row}>
      <div className={styles.tags}>
        {kinds.map(kind => <Tag key={kind} color={colors[kind]}>{changeLabels[kind]}</Tag>)}
      </div>
      <div className={styles.details}>
        {before && after && before.path !== after.path ? (
          <>
            <div className={styles.previous}>调整前　{before.path}</div>
            <div>调整后　{after.path}</div>
          </>
        ) : <div>{after?.path ?? before?.path}</div>}
        {changedLeader && <div>负责人　{before?.leader} → {after?.leader}</div>}
      </div>
    </div>
  );
}

function History({ companyId }: { companyId: number }) {
  const c = useDepartmentChanges(companyId);

  return (
    <>
      <div className={styles.tools}>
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
          <button key={kind} type="button" aria-pressed={kind === c.kind} onClick={() => c.setKind(kind)}>
            {kind === "all" ? "全部记录" : changeLabels[kind]} <strong>{c.history ? c.counts[kind] : "–"}</strong>
          </button>
        ))}
      </div>
      {c.error && (
        <div role="alert">
          {c.error}{c.history && "，当前显示上次加载的记录"} <Button onClick={c.refresh}>重试</Button>
        </div>
      )}
      {c.history ? (
        <HistoryResults history={c.history} batches={c.batches} />
      ) : c.loading && (
        <div className={styles.state} role="status"><Spin /> 正在对比部门快照…</div>
      )}
    </>
  );
}

function HistoryResults({ history, batches }: {
  history: DepartmentHistory;
  batches: ReturnType<typeof useDepartmentChanges>["batches"];
}) {
  return (
    <>
      <div className={styles.note}>
        {history.firstAt && history.lastAt && (
          <div>
            {formatDateTime(history.firstAt).slice(0, 10)} 至 {formatDateTime(history.lastAt).slice(0, 10)}
            {" · "}{history.snapshotCount} 份有效快照 · 按北京时间显示首次发现变动的时间
          </div>
        )}
        {history.skipped > 0 && <div role="alert">已跳过 {history.skipped} 份异常快照，期间的变动可能不完整。</div>}
      </div>
      {history.snapshotCount < 2 ? (
        <Empty description={history.snapshotCount ? "已有首份快照，下次成功同步后即可对比" : "暂无可用的组织快照"} />
      ) : (
        <>
          <p className={styles.note}>同一部门一次同步内的多种变化合为一条记录。“消失”表示本次同步未返回该部门，也可能由通讯录权限变化引起。</p>
          {!batches.length && <Empty description="没有符合条件的架构变动" />}
          {batches.map(batch => (
            <section key={batch.capturedAt} className={styles.batch}>
              <h3>
                <time dateTime={batch.capturedAt}>{batch.time}</time>
                <span>部门总数 {batch.beforeCount} → {batch.afterCount}</span>
              </h3>
              <div className={styles.rows}>
                {batch.changes.map((change, index) => <ChangeRow key={index} change={change} />)}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

export function DepartmentChangesConsole({ companies }: { companies: CompanyOption[] }) {
  const [companyId, setCompanyId] = useState(companies[0]?.id);
  return (
    <div className={`work-surface ${styles.surface}`}>
      {companyId ? (
        <>
          <Select className={styles.company} placeholder="公司主体" value={companyId} onChange={setCompanyId}
            options={companies.map(company => ({ label: company.name, value: company.id }))} />
          <History key={companyId} companyId={companyId} />
        </>
      ) : <Empty description="请先添加公司主体" />}
    </div>
  );
}
