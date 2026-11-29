import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "dist");
const OTA_DIR = path.join(DIST_DIR, "ota");
const PKG_PATH = path.join(ROOT, "package.json");

if (!fs.existsSync(DIST_DIR)) {
  console.error("[ota] dist/ directory not found. Run vite build first.");
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
const baseVersion = pkg.version || "1.0.0";

function collectFiles(dir, relBase = "") {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (rel === "ota" || rel.startsWith("ota/")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full, rel));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files.sort();
}

const files = collectFiles(DIST_DIR);
const hash = crypto.createHash("sha256");
const zip = new AdmZip();

for (const rel of files) {
  const full = path.join(DIST_DIR, rel);
  const content = fs.readFileSync(full);
  hash.update(rel);
  hash.update(content);
  zip.addFile(rel, content);
}

const shortHash = hash.digest("hex").slice(0, 8);
const bundleVersion = `${baseVersion}+${shortHash}`;

fs.mkdirSync(OTA_DIR, { recursive: true });
const zipPath = path.join(OTA_DIR, "bundle.zip");
zip.writeZip(zipPath);

const zipBuffer = fs.readFileSync(zipPath);
const zipChecksum = crypto.createHash("sha256").update(zipBuffer).digest("hex");

const versionManifest = {
  version: bundleVersion,
  url: "/ota/bundle.zip",
  checksum: zipChecksum,
  builtAt: new Date().toISOString(),
  sizeBytes: zipBuffer.length,
};

fs.writeFileSync(
  path.join(OTA_DIR, "version.json"),
  JSON.stringify(versionManifest, null, 2) + "\n",
  "utf8"
);

console.log(
  `[ota] Generated ${bundleVersion} (${(versionManifest.sizeBytes / 1024).toFixed(1)} KB) -> dist/ota/bundle.zip`
);
