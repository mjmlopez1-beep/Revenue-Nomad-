// A version of the code in a folder of its own, with this checkout's packages. For the comparison only, never for a release.
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
export const BOX = process.env.CMP_BOX ?? path.join(tmpdir(), "cmp");
mkdirSync(BOX, { recursive: true });
/** Two suites side by side want the same folder: the second waits until the first has made it. */
export async function alone(name, f) {
  const at = path.join(BOX, `${name}.lock`);
  for (;;) {
    try {
      mkdirSync(at);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  try {
    return await f();
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
}
export function tree(sha) {
  const dir = path.join(BOX, `src-${sha.slice(0, 8)}`);
  if (!existsSync(path.join(dir, ".ready"))) {
    execSync(`git cat-file -e ${sha}^{tree} 2>/dev/null || git fetch --quiet --depth 1 origin ${sha}`, { shell: "/bin/bash", stdio: "inherit" });
    mkdirSync(dir, { recursive: true });
    execSync(`git archive ${sha} | tar -x -C ${dir}`, { shell: "/bin/bash", stdio: "inherit" });
    symlinkSync(path.resolve("node_modules"), path.join(dir, "node_modules"));
    for (const f of ["zz-dumpr.mts", "zz-mkworld.mts", "zz-moment.mts", "zz-mommake.mts", "zz-momworld.mts"]) copyFileSync(path.join("scripts", f), path.join(dir, "scripts", f));
    writeFileSync(path.join(dir, ".ready"), "");
  }
  return dir;
}
