const MINIMUM = [24, 15, 0];
const current = process.versions.node;
const parts = current.split(".").map((part) => Number(part));

/**
 * @param {number[]} a
 * @param {number[]} b
 */
function compareVersions(a, b) {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const aPart = a[index] ?? 0;
    const bPart = b[index] ?? 0;
    if (aPart !== bPart) return aPart - bPart;
  }
  return 0;
}

if (compareVersions(parts, MINIMUM) < 0) {
  console.error(
    `Node >= ${MINIMUM.join(".")} is required (found v${current}). ` +
      "Switch Node version (e.g. `nvm use` / `fnm use`) and try again.",
  );
  process.exit(1);
}
