// The fake npm registry and fake Paseo plugin registry check-move.mjs and check-registry-updates.mjs serve: the
// packument with its dist-tags, each version's metadata with provenance attestations, the tarballs, and the install
// document for the reviewed pin, and npm's own packument for any other package (the plugin's dependencies). `tarballs` maps version -> { bytes, integrity, shasum }; `tags` and `pin` are read on
// every request, so a check moves them by assigning; `base()` is the registry's URL once it listens (with a trailing /).
import { createServer as createHttp } from "node:http";
import { SOURCE_REPOSITORY } from "../server/update-provenance.ts";

export function fakeRegistry({ name: NAME, registryId: REGISTRY_ID, tarballs, tags, pin, base }) {
  const statement = (version, sha512) => ({ _type: "https://in-toto.io/Statement/v1", subject: [{ name: `pkg:npm/${NAME}@${version}`, digest: { sha512 } }], predicateType: "https://slsa.dev/provenance/v1", predicate: { buildDefinition: { externalParameters: { workflow: { repository: SOURCE_REPOSITORY, path: ".github/workflows/release.yml", ref: "refs/heads/main" } } } } });
  const versionDoc = version => {
    const t = tarballs.get(version);
    return { name: NAME, version, dist: { tarball: `${base()}tarballs/${version}.tgz`, integrity: t.integrity, shasum: t.shasum, attestations: { url: `${base()}-/attestations/${version}`, provenance: { predicateType: "https://slsa.dev/provenance/v1" } } } };
  };
  return createHttp((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    const json = body => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-cache" }); res.end(JSON.stringify(body)); };
    if (url === `/${NAME}`) return json({ name: NAME, "dist-tags": tags, versions: Object.fromEntries([...tarballs.keys()].map(v => [v, versionDoc(v)])), time: Object.fromEntries([...tarballs.keys()].map(v => [v, new Date().toISOString()])) });
    // Paseo's plugin registry (PASEO_PLUGIN_REGISTRY): the install document for the reviewed pin.
    if (url === `/plugins/${REGISTRY_ID}.json`) {
      const t = tarballs.get(pin.version);
      return json({ id: REGISTRY_ID, artifact: { kind: "npm", package: NAME, version: pin.version, resolved: `${base()}tarballs/${pin.version}.tgz`, integrity: t.integrity } });
    }
    let m = /^\/paseo-follow-up\/(.+)$/.exec(url); if (m && tarballs.has(m[1])) return json(versionDoc(m[1]));
    m = /^\/-\/attestations\/(.+)$/.exec(url);
    if (m && tarballs.has(m[1])) {
      const hex = Buffer.from(tarballs.get(m[1]).integrity.slice(7), "base64").toString("hex");
      return json({ attestations: [{ predicateType: "https://slsa.dev/provenance/v1", bundle: { dsseEnvelope: { payloadType: "application/vnd.in-toto+json", payload: Buffer.from(JSON.stringify(statement(m[1], hex))).toString("base64") } } }] });
    }
    m = /^\/tarballs\/(.+)\.tgz$/.exec(url);
    if (m && tarballs.has(m[1])) { res.writeHead(200, { "content-type": "application/octet-stream" }); return res.end(tarballs.get(m[1]).bytes); }
    // Any other package (the plugin's runtime dependencies, scripts/plugin-deps.mjs): npm's own packument, whose
    // tarball links point at npm, so `npm install` of the plugin gets its real dependencies.
    if (/^\/(@[^/]+\/)?[^/@]+$/.test(url) && !url.startsWith("/plugins/")) {
      return void fetch(`https://registry.npmjs.org${url}`).then(async r => { res.writeHead(r.status, { "content-type": "application/json" }); res.end(Buffer.from(await r.arrayBuffer())); })
        .catch(() => { res.writeHead(502, { "content-type": "application/json" }); res.end("{}"); });
    }
    res.writeHead(404, { "content-type": "application/json" }); res.end("{}");
  });
}
