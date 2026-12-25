/**
 * Builds the Linux AppImage and includes AppStream metadata in the AppDir.
 *
 * The upstream Neutralino builder has no hook for extra AppDir files, so this
 * wraps its pipeline and injects `usr/share/metainfo/<app-id>.appdata.xml` into
 * the staged AppDir right before appimagetool runs. Without it appimagetool
 * warns that AppStream upstream metadata is missing.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const childProcess = require("node:child_process");

const root = process.cwd();
const config = JSON.parse(
  fs.readFileSync(path.join(root, "neutralino.config.json"), "utf8"),
);
const appId = config.applicationId;
const version = config.version;
const template = fs.readFileSync(
  path.join(root, "packaging", "linux", `${appId}.appdata.xml`),
  "utf8",
);
const buildDate = new Date().toISOString().slice(0, 10);

const originalSpawnSync = childProcess.spawnSync;
childProcess.spawnSync = function patchedSpawnSync(command, args, options) {
  // packagebuilder.js invokes appimagetool as:
  //   appimagetool --runtime-file <runtime> <AppDir> <output.AppImage>
  if (Array.isArray(args) && args[0] === "--runtime-file" && args.length >= 4) {
    const appDir = args[2];
    const binary = fs
      .readdirSync(path.join(appDir, "usr", "bin"))
      .find((entry) => !entry.endsWith(".neu"));
    if (!binary) throw new Error("No application binary found in AppDir");
    const metainfoDir = path.join(appDir, "usr", "share", "metainfo");
    fs.mkdirSync(metainfoDir, { recursive: true });
    const xml = template
      .replaceAll("{{BINARY}}", binary)
      .replaceAll("{{VERSION}}", version)
      .replaceAll("{{DATE}}", buildDate);
    fs.writeFileSync(path.join(metainfoDir, `${appId}.appdata.xml`), xml);

    // appstreamcli validates the launchable desktop entry from the standard
    // applications directory, while the builder only writes it at the AppDir
    // root for appimagetool. Provide it where AppStream expects it as well.
    const applicationsDir = path.join(appDir, "usr", "share", "applications");
    fs.mkdirSync(applicationsDir, { recursive: true });
    fs.copyFileSync(
      path.join(appDir, `${appId}.desktop`),
      path.join(applicationsDir, `${appId}.desktop`),
    );
    console.log(`AppStream metadata added: ${appId}.appdata.xml (${binary}, ${version})`);
  }
  return originalSpawnSync.call(this, command, args, options);
};

const arch = (process.argv[2] || "--x64").replace(/^--/, "");
const builder = require("@neutralinojs-contrib/builder/lib/builder");
await builder.build("appimage", arch, []);
