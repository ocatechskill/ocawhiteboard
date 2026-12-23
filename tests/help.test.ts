import { describe, expect, it } from "vitest";
import { classroomHelpText, shortcutsText } from "../src/desktop/dialogs";
import { buildMenu } from "../src/desktop/menu";

describe("help documentation", () => {
  it("lists classroom shortcuts with defaults and overrides", () => {
    const defaults = shortcutsText();
    expect(defaults).toContain("Timer: F7");
    expect(defaults).toContain("Voting / polling: F8");
    expect(defaults).toContain("Code Block: F9");
    expect(defaults).toContain("Template gallery: F10");

    const custom = shortcutsText({ timer: "Alt+T", voting: "Alt+V" });
    expect(custom).toContain("Timer: Alt+T");
    expect(custom).toContain("Voting / polling: Alt+V");
  });

  it("documents timer and voting behavior", () => {
    const help = classroomHelpText();
    expect(help).toContain("Timer");
    expect(help).toContain("Space starts or pauses");
    expect(help).toContain("+1 min");
    expect(help).toContain("Hide timer when time is up");
    expect(help).toContain("Voting / polling");
    expect(help).toContain("+ Add Option");
    expect(help).toContain("New poll");
    expect(help).toContain("Insert results to board");
    expect(help).toContain("Copy Markdown");
    expect(help).toContain("Copy CSV");
    expect(help).toContain("Drag a widget by its header");
    expect(help).toContain("arrow keys");
    expect(help).toContain("saved locally");

    const custom = classroomHelpText({ timer: "Alt+T", voting: "Alt+V" });
    expect(custom).toContain("Alt+T opens the timer");
    expect(custom).toContain("Alt+V opens the poll");
  });

  it("exposes Timer & voting help in the Help menu", () => {
    const menu = buildMenu({ theme: "system", recent: [] });
    const help = menu.find((item) => item.id === "help");
    expect(help?.menuItems?.some((item) => item.id === "classroom-help")).toBe(true);
  });
});
