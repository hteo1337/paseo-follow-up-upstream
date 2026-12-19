// Proof that a user's install can decode a Telegram voice note. It installs the packed tarball the way Paseo installs
// a plugin from npm (its managed source, acquireNpm: an installation package.json naming the plugin as a dependency,
// then `npm install` with Paseo's flags), and nothing else, so the plugin's runtime dependencies (opus-decoder) come
// only from that install. Then the installed copy's own server/telegram-voice.ts decodes a fake voice note.
//
//   npx tsx scripts/check-voice-install.mjs [--keep]
//
// Uses npm's registry for the dependencies. Packs with --ignore-scripts: the build steps make the generated sources
// and the client bundle, which this check doesn't load.
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { oggOpus } from "../tests/support/ogg.ts";
import { fakeEngine } from "../tests/support/fake-dictation.ts";

const exec = promisify(execFile);
const root = await mkdtemp(join(tmpdir(), "follow-voice-install-"));
try {
  const packed = JSON.parse((await exec("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", root], { timeout: 120_000, maxBuffer: 8 << 20 })).stdout)[0];
  const install = join(root, "install");
  await exec("mkdir", ["-p", install]);
  // Paseo's acquireNpm, @getpaseo/server dist/server/server/plugins/managed-source/npm.js (0.21): the same file, flags.
  await writeFile(join(install, "package.json"), JSON.stringify({ name: "paseo-plugin-installation", version: "1.0.0", private: true, dependencies: { "paseo-follow-up": `file:${join(root, packed.filename)}` } }));
  await exec("npm", ["install", "--ignore-scripts", "--legacy-peer-deps", "--no-audit", "--no-fund", "--package-lock=true", "--lockfile-version=3",
    "--omit-lockfile-registry-resolved=false", "--include=prod", "--omit=dev", "--global=false", "--workspaces=false"], { cwd: install, timeout: 180_000, maxBuffer: 8 << 20 });

  // The installed copy, not this checkout: its imports resolve from the installation's node_modules.
  const voice = await import(join(install, "node_modules/paseo-follow-up/server/telegram-voice.ts"));
  const pool = new voice.DecoderPool();
  const engine = fakeEngine({ words: parts => `heard ${parts.length} parts` });
  async function* pieces(bytes) { for (let i = 0; i < bytes.length; i += 4096) yield bytes.subarray(i, i + 4096); }
  const result = await voice.transcribeVoice(pieces(oggOpus(30)), { pool, engine, sleep: async () => {} });
  pool.close();
  if (result.seconds !== 30 || !/^heard \d+ parts$/.test(result.text) || result.parts < 3) throw new Error(`unexpected result ${JSON.stringify(result)}`);
  console.log(`voice-install: OK, installed as Paseo installs from npm (${packed.filename}), decoded a 30 s fake note into ${result.parts} parts`);
} finally {
  if (!process.argv.includes("--keep")) await rm(root, { recursive: true, force: true });
  else console.log(`kept ${root}`);
}
