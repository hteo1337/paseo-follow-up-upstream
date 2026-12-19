// A packed copy installed from a folder (`paseo plugin install <dir>`) gets no `npm install`, unlike Paseo's npm
// installs, which install `dependencies` next to the package. Every check that installs the unpacked tarball calls
// linkRuntimeDeps first, so the worker's runtime dependencies (opus-decoder for Telegram voice notes) resolve the same
// way: each one and its own dependencies, linked from this checkout's node_modules (offline, nothing downloaded).
import { mkdir, readFile, symlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export async function linkRuntimeDeps(pluginDir, from = process.cwd()) {
  const modules = resolve(from, "node_modules");
  const read = async dir => JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  const queue = Object.keys((await read(pluginDir)).dependencies ?? {});
  const done = new Set();
  while (queue.length) {
    const name = queue.shift();
    if (done.has(name)) continue;
    done.add(name);
    const source = join(modules, name);
    const pkg = await read(source).catch(() => { throw new Error(`${name} is a runtime dependency but isn't in ${modules}: run npm install`); });
    const target = join(pluginDir, "node_modules", name);
    await mkdir(dirname(target), { recursive: true });
    await symlink(source, target, "dir").catch(error => { if (error.code !== "EEXIST") throw error; });
    queue.push(...Object.keys(pkg.dependencies ?? {}));
  }
  return [...done];
}
