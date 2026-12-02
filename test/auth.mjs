import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
fs.copyFileSync(path.join(HERE, "..", "dist", "worker.js"), path.join(HERE, "c.mjs"));
const M = (await import("./c.mjs?auth")).default;

const calls = [];
globalThis.fetch = async (input, init) => {
  let req;
    try { req = new Request(input, init || {}); } catch { req = input instanceof Request ? input.clone() : new Request(String(input)); }
  calls.push({ url: req.url, auth: req.headers.get("authorization") || "" });
  if (req.url.includes("/token?"))
    return new Response(JSON.stringify({ token: "ISSUED" }), { headers: { "content-type": "application/json" } });
  return new Response("ok", { status: 200 });
};

async function hit(url, headers, env) {
  calls.length = 0;
  const r = await M.fetch(new Request(url, { headers }), env || {}, {});
  await r.text();
  return calls;
}
let bad = 0;
const ok = (c, m) => (c ? console.log("  PASS", m) : (bad++, console.log("  FAIL", m)));

console.log("1) 客户端 Bearer 透传，不换票");
let c = await hit("https://h/v2/library/nginx/manifests/latest", {
  "user-agent": "docker/24",
  authorization: "Bearer CLIENT-TOKEN",
});
ok(c.length === 1 && !c[0].url.includes("/token"), "只打一次上游");
ok(c[0].auth === "Bearer CLIENT-TOKEN", "Authorization 原样透传 (" + c[0].auth + ")");

console.log("2) 客户端 Basic 换票");
c = await hit("https://h/token?service=registry.docker.io&scope=repository:library/nginx:pull", {
  "user-agent": "docker/24",
  authorization: "Basic dXNlcjpwYXNz",
});
ok(c[0].auth === "Basic dXNlcjpwYXNz", "Basic 转发到 auth.docker.io (" + c[0].auth + ")");

console.log("3) Worker 变量凭据换票");
c = await hit("https://h/v2/library/nginx/blobs/sha256:abc", { "user-agent": "docker/24" }, {
  DOCKER_USER: "hubuser",
  DOCKER_PASS: "hubpass",
});
const tk = c.find((x) => x.url.includes("/token?"));
ok(!!tk, "先换票");
ok(tk && tk.auth === "Basic " + Buffer.from("hubuser:hubpass").toString("base64"), "变量凭据生效 (" + (tk && tk.auth) + ")");
const up = c.find((x) => !x.url.includes("/token?"));
ok(up && up.auth === "Bearer ISSUED", "上游用签发的 token (" + (up && up.auth) + ")");

console.log("4) 无凭据仍走匿名");
c = await hit("https://h/v2/library/nginx/manifests/latest", { "user-agent": "docker/24" });
const tk2 = c.find((x) => x.url.includes("/token?"));
ok(tk2 && tk2.auth === "", "匿名换票不带 Authorization");

console.log(bad ? `\n${bad} FAILED` : "\nALL AUTH CHECKS PASSED");
process.exit(bad ? 1 : 0);
