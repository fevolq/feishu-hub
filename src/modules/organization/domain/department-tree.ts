export type DepartmentTreeSource = {
  openDepartmentId: string;
  parentOpenDepartmentId: string | null;
  name: string;
};

export type DepartmentTreeNode = {
  key: string;
  title: string;
  children: DepartmentTreeNode[];
};

type PathNode = { name: string; parentId: string | null };

export function getDepartmentPathNames(tree: ReadonlyMap<string, PathNode>, department: PathNode) {
  const names: string[] = [];
  const seen = new Set<PathNode>();
  let current: PathNode | undefined = department;
  while (current && !seen.has(current)) {
    seen.add(current);
    names.push(current.name);
    current = current.parentId ? tree.get(current.parentId) : undefined;
  }
  return names.reverse();
}

export const buildDepartmentTree = (departments: DepartmentTreeSource[]) => {
  const nodes = new Map<string, DepartmentTreeNode>();
  const roots: DepartmentTreeNode[] = [];

  for (const department of departments) {
    nodes.set(department.openDepartmentId, {
      key: department.openDepartmentId,
      title: department.name,
      children: []
    });
  }

  for (const department of departments) {
    const node = nodes.get(department.openDepartmentId);
    if (!node) continue;

    if (department.parentOpenDepartmentId && nodes.has(department.parentOpenDepartmentId)) {
      nodes.get(department.parentOpenDepartmentId)?.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
};

export const getDescendantDepartmentIds = (
  departments: DepartmentTreeSource[],
  departmentId: string
) => {
  const childrenByParent = new Map<string, string[]>();

  for (const department of departments) {
    if (!department.parentOpenDepartmentId) continue;
    childrenByParent.set(department.parentOpenDepartmentId, [
      ...(childrenByParent.get(department.parentOpenDepartmentId) || []),
      department.openDepartmentId
    ]);
  }

  const ids: string[] = [];
  const queue = [...(childrenByParent.get(departmentId) || [])];

  while (queue.length) {
    const current = queue.shift();
    if (!current) continue;
    ids.push(current);
    queue.push(...(childrenByParent.get(current) || []));
  }

  return ids;
};
