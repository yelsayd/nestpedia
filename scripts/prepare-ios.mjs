import { copyFile, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const pluginSrc = resolve("ios-plugin/NestpediaPlugin.swift");
const pluginDest = resolve("ios/App/App/NestpediaPlugin.swift");
const pbx = resolve("ios/App/App.xcodeproj/project.pbxproj");

if (!existsSync(pluginSrc) || !existsSync(pbx)) {
  console.error("iOS project or plugin source is missing.");
  process.exit(1);
}

await copyFile(pluginSrc, pluginDest);

let project = await readFile(pbx, "utf8");
if (!project.includes("NestpediaPlugin.swift")) {
  const fileRef = "A1B2C3D41E2F3A4B5C6D7E8F";
  const buildRef = "A1B2C3D41E2F3A4B5C6D7E90";
  project = project.replace(
    "/* Begin PBXBuildFile section */",
    `/* Begin PBXBuildFile section */\n\t\t${buildRef} /* NestpediaPlugin.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${fileRef} /* NestpediaPlugin.swift */; };`,
  );
  project = project.replace(
    "/* Begin PBXFileReference section */",
    `/* Begin PBXFileReference section */\n\t\t${fileRef} /* NestpediaPlugin.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = NestpediaPlugin.swift; sourceTree = "<group>"; };`,
  );
  project = project.replace(
    /(\/\* App \*\/ = \{\s*isa = PBXGroup;\s*children = \()/,
    `$1\n\t\t\t\t${fileRef} /* NestpediaPlugin.swift */,`,
  );
  project = project.replace(
    /(\/\* Sources \*\/ = \{\s*isa = PBXSourcesBuildPhase;\s*buildActionMask = 2147483647;\s*files = \()/,
    `$1\n\t\t\t\t${buildRef} /* NestpediaPlugin.swift in Sources */,`,
  );
  await writeFile(pbx, project);
}

console.log("Copied NestpediaPlugin.swift into the iOS app target.");
