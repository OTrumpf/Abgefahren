import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GripButton, SortableList, dropIndex, moveItem } from "./SortableList";

afterEach(cleanup);

describe("moveItem", () => {
  it("verschiebt nach vorn und nach hinten", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
  it("ändert bei ungültigen Positionen nichts", () => {
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});

describe("dropIndex", () => {
  const rects = [0, 1, 2].map(i => ({ top: i * 60, bottom: i * 60 + 50 }));
  it("findet die Zielposition nach dem Mittelpunkt", () => {
    expect(dropIndex(rects, 0, 0)).toBe(0);
    expect(dropIndex(rects, 0, 70)).toBe(1);
    expect(dropIndex(rects, 0, 500)).toBe(2);
    expect(dropIndex(rects, 2, -500)).toBe(0);
  });
});

function Demo({ onMove }: { onMove: (a: number, b: number) => void }) {
  return <SortableList items={["Eins", "Zwei", "Drei"]} getKey={x => x} onMove={onMove} label="Test"
    renderItem={(x, _i, h) => <><GripButton handle={h} label={x} /><span>{x}</span></>} />;
}

describe("SortableList", () => {
  it("verschiebt mit Pfeiltasten auf dem Griff", () => {
    const onMove = vi.fn();
    render(<Demo onMove={onMove} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Zwei verschieben" }), { key: "ArrowDown" });
    expect(onMove).toHaveBeenCalledWith(1, 2);
    fireEvent.keyDown(screen.getByRole("button", { name: "Zwei verschieben" }), { key: "ArrowUp" });
    expect(onMove).toHaveBeenCalledWith(1, 0);
  });
  it("verschiebt nicht über die Enden hinaus", () => {
    const onMove = vi.fn();
    render(<Demo onMove={onMove} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Eins verschieben" }), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByRole("button", { name: "Drei verschieben" }), { key: "ArrowDown" });
    expect(onMove).not.toHaveBeenCalled();
  });
  it("zieht per Zeiger an die neue Stelle", () => {
    const onMove = vi.fn();
    render(<Demo onMove={onMove} />);
    const lis = screen.getAllByRole("listitem");
    lis.forEach((li, i) => { li.getBoundingClientRect = () => ({ top: i * 60, bottom: i * 60 + 50, left: 0, right: 100, width: 100, height: 50, x: 0, y: i * 60, toJSON() {} }); });
    const grip = screen.getByRole("button", { name: "Eins verschieben" });
    fireEvent.pointerDown(grip, { pointerId: 1, clientY: 20, button: 0 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 140 });
    fireEvent.pointerUp(grip, { pointerId: 1, clientY: 140 });
    expect(onMove).toHaveBeenCalledWith(0, 2);
  });
});
