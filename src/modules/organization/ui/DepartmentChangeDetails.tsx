import {
  IconArrowRight, IconBranch, IconEdit, IconMindMapping, IconMinus,
  IconPlus, IconSwap, IconUser
} from "@arco-design/web-react/icon";
import type { DepartmentChange } from "../domain/department-changes";
import { changeLabels, type TimelineBatch } from "./useDepartmentChanges";
import styles from "./DepartmentChanges.module.css";

const icons = {
  added: IconPlus, removed: IconMinus, renamed: IconEdit, moved: IconSwap, leader: IconUser,
  merged: IconMindMapping, split: IconBranch
};

function DepartmentSide({ change, side }: { change: DepartmentChange; side: "before" | "after" }) {
  const department = change[side];
  const after = side === "after";
  const path = department?.path.split(" / ") ?? [];
  const name = path.pop();
  const otherPath = change[after ? "before" : "after"]?.path.split(" / ").slice(0, -1);

  return (
    <div className={styles.side} role="group" aria-label={after ? "变动后" : "变动前"}>
      <span className={styles.mobileLabel} aria-hidden="true">{after ? "变动后" : "变动前"}</span>
      {department ? (
        <div>
          <strong className={after && change.kinds.includes("renamed") ? styles.highlight : undefined}>
            {name}
          </strong>
          {change.kinds.includes("leader") && (
            <span className={styles.leader}><IconUser />{department.leader}</span>
          )}
          {path.length > 0 && (
            <div className={styles.path}>
              {path.map((part, i) => (
                <span key={i}>
                  {i > 0 && <span className={styles.separator}> &gt; </span>}
                  <span className={after && otherPath && otherPath[i] !== part ? styles.highlight : undefined}>{part}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : <span className={styles.missing}>{after ? "本次快照未返回" : "上次快照未出现"}</span>}
    </div>
  );
}

function ChangeRow({ change }: { change: DepartmentChange }) {
  const merge = change.kinds.includes("merged");
  return (
    <li className={styles.row}>
      <div className={styles.tags}>
        {change.kinds.map(kind => {
          const Icon = icons[kind];
          return <span key={kind} data-kind={kind}><Icon />{changeLabels[kind]}</span>;
        })}
      </div>
      <DepartmentSide change={change} side="before" />
      <IconArrowRight className={styles.arrow} />
      <DepartmentSide change={change} side="after" />
      {change.related && (
        <div className={styles.related} data-kind={merge ? "merged" : "split"}>
          <strong>{merge ? "成员来自" : "成员转入"}</strong>
          {change.related.map(({ path, count }, i) => (
            <span key={i}>{path.replaceAll(" / ", " > ")} <b>{count} 人</b></span>
          ))}
        </div>
      )}
    </li>
  );
}

export function DepartmentChangeDetails({ batch }: { batch: TimelineBatch }) {
  const { time, capturedAt, beforeCount, afterCount, changes } = batch;
  const delta = afterCount - beforeCount;
  return (
    <section className={`work-surface ${styles.details}`} aria-label="变动详情">
      <header className={styles.summary} aria-live="polite" aria-atomic="true">
        <h2>
          <time dateTime={capturedAt}>{time.slice(0, 10)} <span>{time.slice(11)}</span></time>
          <span className={styles.total}>{changes.length} 条变动</span>
        </h2>
        <div className={styles.departments}>
          部门总数 <strong>{beforeCount}</strong> <IconArrowRight /> <strong>{afterCount}</strong>
          {delta !== 0 && <b data-kind={delta > 0 ? "added" : "removed"}>{delta > 0 && "+"}{delta}</b>}
        </div>
      </header>
      <div className={styles.columns} aria-hidden="true">
        <span>变动类型</span><span>变动前</span><span /><span>变动后</span>
      </div>
      <ul className={styles.rows}>
        {changes.map((change, i) => <ChangeRow key={i} change={change} />)}
      </ul>
    </section>
  );
}
