import { getDepartmentPathNames } from "./department-tree";

export type SnapshotDepartment = {
  name: string;
  parentId: string | null;
  leaderId: string;
  leaderName: string | null;
};

export type DepartmentSnapshot = Map<string, SnapshotDepartment>;
export type ChangeKind = "added" | "removed" | "renamed" | "moved" | "leader";

type DepartmentView = {
  path: string;
  leader: string;
};

export type DepartmentChange = {
  kinds: ChangeKind[];
  before: DepartmentView | null;
  after: DepartmentView | null;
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
  skipped: number;
  batches: DepartmentChangeBatch[];
};

function describe(tree: DepartmentSnapshot, department: SnapshotDepartment): DepartmentView {
  return {
    path: getDepartmentPathNames(tree, department).join(" / "),
    leader: department.leaderId ? department.leaderName || "姓名不可见" : "未设置"
  };
}

export function diffDepartments(previous: DepartmentSnapshot, current: DepartmentSnapshot) {
  const changes: DepartmentChange[] = [];
  for (const [id, before] of previous) {
    const after = current.get(id);
    if (!after) {
      changes.push({ kinds: ["removed"], before: describe(previous, before), after: null });
      continue;
    }
    // Only a direct parent change counts as a move, even when the full path changes.
    const kinds: ChangeKind[] = [];
    if (before.name !== after.name) kinds.push("renamed");
    if (before.parentId !== after.parentId) kinds.push("moved");
    if (before.leaderId !== after.leaderId) kinds.push("leader");
    if (kinds.length) {
      changes.push({ kinds, before: describe(previous, before), after: describe(current, after) });
    }
  }
  for (const [id, after] of current) {
    if (!previous.has(id)) {
      changes.push({ kinds: ["added"], before: null, after: describe(current, after) });
    }
  }
  return changes;
}
