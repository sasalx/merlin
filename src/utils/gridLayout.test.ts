import { GridStackEngine } from "gridstack/dist/gridstack-engine.js";
import { describe, expect, it } from "vitest";

import { hasMatchingGridLayout } from "~/utils/gridLayout";

import { gridColumns, isValidGridLayout } from "~shared/configuration";

describe("GridStack 14 float mode", () => {
  it("skips drag feedback but detects coordinates that Cancel must restore", () => {
    const engine = new GridStackEngine({ column: gridColumns, mode: "float" });
    const saved = [{ id: "small", x: 2, y: 1, w: 1, h: 1 }];
    const small = engine.addNode({ ...saved[0] });

    expect(hasMatchingGridLayout(engine.nodes, saved)).toBe(true);
    engine.beginUpdate(small);
    engine.moveNode(small, { x: 3, y: 3 });
    engine.endUpdate();
    expect(
      hasMatchingGridLayout(engine.nodes, [
        { id: "small", x: 3, y: 3, w: 1, h: 1 },
      ]),
    ).toBe(true);
    expect(hasMatchingGridLayout(engine.nodes, saved)).toBe(false);
    expect(
      hasMatchingGridLayout(engine.nodes, [
        { id: "small", x: 3, y: 3, w: 2, h: 1 },
      ]),
    ).toBe(false);

    expect(
      hasMatchingGridLayout(engine.nodes, [
        { id: "different", x: 3, y: 3, w: 1, h: 1 },
      ]),
    ).toBe(false);
    expect(hasMatchingGridLayout(engine.nodes, [])).toBe(false);
  });

  it("compares item positions by ID regardless of array order", () => {
    const nodes = [
      { id: "large", x: 0, y: 0, w: 2, h: 2 },
      { id: "small", x: 2, y: 1, w: 1, h: 1 },
    ];

    expect(hasMatchingGridLayout(nodes, [...nodes].reverse())).toBe(true);
  });

  it("keeps the exact lower-half placement and preserves gaps after movement", () => {
    const engine = new GridStackEngine({ column: gridColumns, mode: "float" });
    const large = engine.addNode({ id: "large", x: 0, y: 0, w: 2, h: 2 });
    const small = engine.addNode({ id: "small", x: 2, y: 1, w: 1, h: 1 });

    expect(small.y).toBe(1);
    engine.beginUpdate(small);
    engine.moveNode(small, { x: 3, y: 3 });
    engine.endUpdate();
    expect(small.y).toBe(3);
    engine.beginUpdate(small);
    engine.moveNode(small, { x: 2, y: 1 });
    engine.endUpdate();
    expect(small).toMatchObject({ x: 2, y: 1, w: 1, h: 1 });
    expect(large).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
  });

  it("resolves a collision without leaving overlapping rectangles", () => {
    const engine = new GridStackEngine({ column: gridColumns, mode: "float" });
    const large = engine.addNode({ id: "large", x: 0, y: 0, w: 2, h: 2 });
    const small = engine.addNode({ id: "small", x: 2, y: 1, w: 1, h: 1 });

    engine.beginUpdate(small);
    engine.moveNode(small, { x: 1, y: 1 });
    engine.endUpdate();
    expect(engine.collide(large)).toBeUndefined();
    expect(engine.collide(small)).toBeUndefined();
    expect(
      isValidGridLayout(
        engine.nodes.map((node) => ({
          id: node.id,
          x: node.x,
          y: node.y,
          w: node.w,
          h: node.h,
        })),
      ),
    ).toBe(true);
  });
});
