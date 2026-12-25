import { describe, expect, it } from "vitest";
import { formatReleaseNotes, platformLabel } from "../scripts/release-notes.mjs";

describe("release notes", () => {
  it("labels release asset platforms", () => {
    expect(platformLabel("ocawhiteboard-setup.exe")).toBe("Windows installer");
    expect(platformLabel("dev.ocawhiteboard.app_0.6.8_amd64.deb")).toBe("Debian / Ubuntu package");
    expect(platformLabel("dev.ocawhiteboard.app-0.6.8-x64.AppImage")).toBe("Linux AppImage");
    expect(platformLabel("notes.zip")).toBe("Asset");
  });

  it("lists commits and downloads, omitting the checksum file from the table", () => {
    const notes = formatReleaseNotes({
      tag: "v0.7.0",
      repo: "example/board",
      commits: [
        { hash: "abc1234", subject: "Add a feature" },
        { hash: "def5678", subject: "Fix a bug" },
      ],
      files: [
        "SHA256SUMS.txt",
        "ocawhiteboard-setup.exe",
        "dev.ocawhiteboard.app_0.7.0_amd64.deb",
        "dev.ocawhiteboard.app-0.7.0-x64.AppImage",
      ],
    });

    expect(notes).toContain("## What's changed");
    expect(notes).toContain("- Add a feature (`abc1234`)");
    expect(notes).toContain("- Fix a bug (`def5678`)");
    expect(notes).toContain("| Windows installer | `ocawhiteboard-setup.exe` |");
    expect(notes).toContain("| Debian / Ubuntu package | `dev.ocawhiteboard.app_0.7.0_amd64.deb` |");
    expect(notes).toContain("| Linux AppImage | `dev.ocawhiteboard.app-0.7.0-x64.AppImage` |");
    expect(notes).not.toContain("| Asset | `SHA256SUMS.txt` |");
    expect(notes).toContain("https://github.com/example/board/releases/tag/v0.7.0");
    expect(notes).toContain("SHA256SUMS.txt");
  });

  it("handles releases without commits or files", () => {
    const notes = formatReleaseNotes({
      tag: "v0.0.1",
      commits: [],
      files: ["SHA256SUMS.txt"],
    });
    expect(notes).toContain("No commit summary available.");
    expect(notes).toContain("No build assets were attached.");
  });
});
