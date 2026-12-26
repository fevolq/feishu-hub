import { getDepartmentPathNames } from "./department-tree";

export type SnapshotDepartment = {
  name: string;
  parentId: string | null;
  leaderId: string;
  leaderName: string | null;
  memberIds?: Set<string>;
};

export type DepartmentSnapshot = Map<string, SnapshotDepartment>;
export type ChangeKind = "added" | "removed" | "renamed" | "moved" | "leader" | "merged" | "split";

type DepartmentView = {
  path: string;
  leader: string;
};

export type DepartmentChange = {
  kinds: ChangeKind[];
  before: DepartmentView | null;
  after: DepartmentView | null;
  related?: { path: string; count: number }[];
};

export type DepartmentChangeBatch = {
  capturedAt: string;
  beforeCount: number;
  afterCount: number;
  changes: DepartmentChange[];
};

export type DepartmentHistory = {
  firstAt: string | null;
  lastAt: string | null;
  snapshotCount: number;
  hasEarlier: boolean;
  skipped: number;
  batches: DepartmentChangeBatch[];
};

function describe(tree: DepartmentSnapshot, department: SnapshotDepartment): DepartmentView {
  return {
    path: getDepartmentPathNames(tree, department).join(" / "),
    leader: department.leaderId ? department.leaderName || "姓名不可见" : "未设置"
  };
}

// An inferred relationship annotates an existing change and never adds to the record total.
function withMembershipEvidence(
  change: DepartmentChange,
  kind: "merged" | "split",
  anchor: SnapshotDepartment,
  candidates: SnapshotDepartment[],
  tree: DepartmentSnapshot
): DepartmentChange {
  const members = anchor.memberIds;
  if (!members || members.size < 4 || candidates.length < 2) return change;
  const related = [];
  let total = 0;
  for (const department of candidates) {
    if (!department.memberIds) continue;
    let count = 0;
    for (const id of department.memberIds) if (members.has(id)) count++;
    // Each flow must represent a majority of its branch, and together a majority of the anchor.
    if (count < 2 || count * 2 <= department.memberIds.size) continue;
    related.push({ path: describe(tree, department).path, count });
    total += count;
  }
  if (related.length < 2 || total * 2 <= members.size) return change;
  return { ...change, kinds: [...change.kinds, kind], related };
}

export function diffDepartments(previous: DepartmentSnapshot, current: DepartmentSnapshot, consecutive = true) {
  const changes: DepartmentChange[] = [];
  const added = [...current].filter(([id]) => !previous.has(id)).map(([, department]) => department);
  const removed = [...previous].filter(([id]) => !current.has(id)).map(([, department]) => department);
  for (const [id, before] of previous) {
    const after = current.get(id);
    const kinds: ChangeKind[] = [];
    if (after) {
      // Only a direct parent change counts as a move, even when the full path changes.
      if (before.name !== after.name) kinds.push("renamed");
      if (before.parentId !== after.parentId) kinds.push("moved");
      if (before.leaderId !== after.leaderId) kinds.push("leader");
    } else {
      kinds.push("removed");
    }
    if (!kinds.length) continue;
    const change = { kinds, before: describe(previous, before), after: after ? describe(current, after) : null };
    changes.push(consecutive && (!after || kinds.includes("renamed"))
      ? withMembershipEvidence(change, "split", before, added, current)
      : change);
  }
  for (const after of added) {
    const change: DepartmentChange = { kinds: ["added"], before: null, after: describe(current, after) };
    changes.push(consecutive ? withMembershipEvidence(change, "merged", after, removed, previous) : change);
  }
  return changes;
}
