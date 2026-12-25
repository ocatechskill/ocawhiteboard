import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * Neutralino client-library helpers that run in the renderer and either only
 * talk to another native API or are composite wrappers. They are not native
 * APIs themselves; the APIs they delegate to are listed on the right.
 */
const CLIENT_SIDE: Record<string, string[]> = {
  // Listens for pointerdown in the page and calls window.beginDrag when it fires.
  "window.setDraggableRegion": ["window.beginDrag"],
  // Reads the current size with window.getSize before applying window.setSize.
  "window.setSize": ["window.getSize", "window.setSize"],
};

describe("nativeAllowList", () => {
  it("covers exactly the Neutralino APIs the app calls", () => {
    const config = JSON.parse(
      readFileSync(join(ROOT, "neutralino.config.json"), "utf8"),
    ) as { nativeAllowList: string[] };
    const allowList = config.nativeAllowList;

    const called = new Set<string>();
    for (const file of sourceFiles(join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(
        /nl\(\)\s*\.\s*([A-Za-z]+)\s*\.\s*([A-Za-z]+)/g,
      )) {
        called.add(`${match[1]}.${match[2]}`);
      }
    }
    expect(called.size).toBeGreaterThan(0);

    const required = new Set<string>();
    for (const call of called) {
      for (const native of CLIENT_SIDE[call] ?? [call]) required.add(native);
    }

    // No wildcards or namespace prefixes: each entry is one concrete API.
    for (const entry of allowList) {
      expect(entry).toMatch(/^[a-z]+\.[A-Za-z]+$/);
    }
    // Exact match in both directions catches both missing APIs (blocked at
    // runtime) and stale entries that silently widen the permission surface.
    expect([...required].sort()).toEqual([...allowList].sort());
  });

  it("keeps the window.getPosition permission needed by resize handles", () => {
    const config = JSON.parse(
      readFileSync(join(ROOT, "neutralino.config.json"), "utf8"),
    ) as { nativeAllowList: string[] };
    expect(config.nativeAllowList).toContain("window.getPosition");
    expect(config.nativeAllowList).toContain("window.beginDrag");
  });
});
