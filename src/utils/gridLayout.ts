import type { GridStackNode } from "gridstack";

import type { GridLayout } from "~shared/configuration";

export const gridCellHeight = 96;

export function hasMatchingGridLayout(
  nodes: readonly GridStackNode[],
  layout: GridLayout,
): boolean {
  if (nodes.length !== layout.length) {
    return false;
  }

  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  return layout.every((item) => {
    const node = nodesById.get(item.id);

    return (
      node !== undefined &&
      node.x === item.x &&
      node.y === item.y &&
      node.w === item.w &&
      node.h === item.h
    );
  });
}
