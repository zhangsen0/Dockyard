import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
fs.copyFileSync(path.join(HERE, "..", "_worker.js"), path.join(HERE, "a.mjs"));
fs.copyFileSync(path.join(HERE, "..", "dist", "worker.js"), path.join(HERE, "b.mjs"));

const A = (await import("./a.mjs?1")).default;
const B = (await import("./b.mjs?1")).default;

const log = [];
function stub(tag) {
  globalThis.fetch = async (input, init) => {
    let req;
    try { req = new Request(input, init || {}); } catch { req = input instanceof Request ? input.clone() : new Request(String(input)); }
    const h = {};
    for (const [k, v] of req.headers) h[k.toLowerCase()] = v;
    let body = null;
    try {
      body = req.body ? await new Response(req.body).text() : null;
    } catch {}
    log.push({ tag, url: req.url, method: req.method, headers: h, body });
    const href = req.url;
    if (href.includes("/token?")) {
      return new Response(JSON.stringify({ token: "TK-SECRET" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (href.includes("redirect-me")) {
      return new Response("", { status: 302, headers: { location: "https://cdn.example.com/x?sig=1" } });
    }
    return new Response("BODY:" + href, {
      status: href.includes("missing") ? 404 : 200,
      headers: {
        "content-type": "application/json",
        "www-authenticate": 'Bearer realm="https://auth.docker.io/token",service="registry.docker.io"',
      },
    });
  };
}

const CASES = [
  ["home-mozilla", "https://docker.example.com/", { "user-agent": "Mozilla/5.0 (Windows NT 10.0)" }, {}],
  ["home-curl", "https://docker.example.com/", { "user-agent": "curl/8.4.0" }, {}],
  ["home-302", "https://docker.example.com/", { "user-agent": "Mozilla/5.0" }, { URL302: "https://go.example.com/" }],
  ["home-nginx", "https://docker.example.com/", { "user-agent": "Mozilla/5.0" }, { URL: "nginx" }],
  ["home-url", "https://docker.example.com/", { "user-agent": "Mozilla/5.0" }, { URL: "https://landing.example.com/" }],
  ["netcraft", "https://docker.example.com/v2/", { "user-agent": "Netcraft/1.0" }, {}],
  ["ua-env", "https://docker.example.com/v2/", { "user-agent": "badbot/2" }, { UA: "badbot evilbot" }],
  ["v2-generic", "https://docker.example.com/v2/", { "user-agent": "docker/24.0" }, {}],
  ["manifest-curl", "https://docker.example.com/v2/library/nginx/manifests/latest", { "user-agent": "docker/24.0", accept: "application/vnd.oci.image.index.v1+json" }, {}],
  ["manifest-mozilla", "https://docker.example.com/v2/library/nginx/manifests/latest", { "user-agent": "Mozilla/5.0" }, {}],
  ["ghcr", "https://ghcr.example.com/v2/foo/bar/manifests/v1", { "user-agent": "docker/24.0" }, {}],
  ["k8s-gcr", "https://k8s-gcr.example.com/v2/pause/manifests/3.9", { "user-agent": "docker/24.0" }, {}],
  ["quay", "https://quay.example.com/v2/org/img/blobs/sha256:abc", { "user-agent": "docker/24.0" }, {}],
  ["ns-param", "https://docker.example.com/v2/x/y/manifests/z?ns=ghcr.io", { "user-agent": "docker/24.0" }, {}],
  ["hubhost", "https://docker.example.com/v2/x/y/manifests/z?hubhost=quay.io", { "user-agent": "docker/24.0" }, {}],
  ["token", "https://docker.example.com/token?service=registry.docker.io&scope=repository:library/nginx:pull", { "user-agent": "docker/24.0", accept: "application/json" }, {}],
  ["v1-search", "https://docker.example.com/v1/search?q=library/nginx", { "user-agent": "Mozilla/5.0" }, {}],
  ["v1-search-bare", "https://docker.example.com/v1/search?q=library/", { "user-agent": "Mozilla/5.0" }, {}],
  ["colon-path", "https://docker.example.com/v2/foo:tag/manifests/latest?x=1", { "user-agent": "docker/24.0" }, {}],
  ["tags-list", "https://docker.example.com/v2/library/redis/tags/list", { "user-agent": "docker/24.0" }, {}],
  ["redirect", "https://docker.example.com/v2/redirect-me", { "user-agent": "docker/24.0" }, {}],
  ["missing", "https://docker.example.com/v2/missing/blobs/sha256:deadbeef", { "user-agent": "docker/24.0" }, {}],
  ["amz", "https://docker.example.com/v2/library/x/manifests/y", { "user-agent": "aws-cli/2", "x-amz-content-sha256": "SHA256HASH" }, {}],
  ["auth-passthru", "https://docker.example.com/v2/library/x/manifests/y", { "user-agent": "docker/24", authorization: "Basic abc" }, {}],
  ["preflight", "https://docker.example.com/v2/redirect-me", { "user-agent": "docker/24", "access-control-request-headers": "x" }, {}, "OPTIONS"],
  ["bearer-passthru", "https://docker.example.com/v2/library/x/manifests/y", { "user-agent": "docker/24", authorization: "Bearer CLIENT-TOKEN" }, {}],
  ["basic-token", "https://docker.example.com/token?service=registry.docker.io&scope=repository:library/x:pull", { "user-agent": "docker/24", authorization: "Basic dXNlcjpwYXNz" }, {}],
  ["env-creds", "https://docker.example.com/v2/library/x/blobs/sha256:abc", { "user-agent": "docker/24" }, { DOCKER_USER: "hubuser", DOCKER_PASS: "hubpass" }],
  ["env-creds-token", "https://docker.example.com/token?service=registry.docker.io&scope=repository:library/x:pull", { "user-agent": "docker/24" }, { DOCKER_USER: "hubuser", DOCKER_PASS: "hubpass" }],
];

async function run(mod, tag) {
  log.length = 0;
  stub(tag);
  const out = [];
  for (const [name, url, headers, env, method] of CASES) {
    const req = new Request(url, { method: method || "GET", headers });
    let res;
    try {
      res = await mod.fetch(req, env || {}, {});
      const body = await res.text();
      const h = {};
      for (const [k, v] of res.headers) h[k.toLowerCase()] = v;
      out.push({ name, status: res.status, headers: h, body: body.slice(0, 300) });
    } catch (e) {
      out.push({ name, error: String(e), stack: (e.stack || "").split("\n").slice(0, 3) });
    }
  }
  return { out, calls: JSON.parse(JSON.stringify(log)) };
}

const ra = await run(A, "A");
const rb = await run(B, "B");
const na = ra.out.map((x) => JSON.stringify(x));
const nb = rb.out.map((x) => JSON.stringify(x));
const sig = (c) => JSON.stringify([c.url, c.method, c.body, c.headers.authorization || "", c.headers.host || ""]);
const ca = ra.calls.map(sig);
const cb = rb.calls.map(sig);

let fail = 0;
for (let i = 0; i < CASES.length; i++) {
  const sameRes = na[i] === nb[i];
  const sameCall = ca[i] === cb[i];
  if (!sameRes || !sameCall) {
    fail++;
    console.log(`\n### DIFF ${CASES[i][0]}  resp=${sameRes ? "ok" : "DIFF"} upstream=${sameCall ? "ok" : "DIFF"}`);
    if (!sameRes) {
      const a = JSON.parse(na[i]), b = JSON.parse(nb[i]);
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k]))
          console.log("  ", k, "\n    A:", JSON.stringify(a[k]).slice(0, 200), "\n    B:", JSON.stringify(b[k]).slice(0, 200));
      }
    }
    if (!sameCall) {
      console.log("   A:", ca[i], "\n   B:", cb[i]);
    }
  }
}
console.log(`\n=== cases=${CASES.length} identical=${CASES.length - fail} diff=${fail}`);
console.log("upstream calls A:", ra.calls.length, "B:", rb.calls.length);
console.log("\n--- 出站样本 (B) ---");
for (const c of rb.calls.slice(0, 6)) console.log(c.method, c.url, "host=", c.headers.host || "");
process.exit(fail ? 1 : 0);
