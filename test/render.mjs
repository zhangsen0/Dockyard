const m = (await import("../dist/worker.js?x")).default;
globalThis.fetch = async () => new Response("x");
const r = await m.fetch(new Request("https://docker.demo.com/", { headers: { "user-agent": "Mozilla/5.0" } }), {}, {});
const t = await r.text();
console.log("status", r.status, "ct", r.headers.get("content-type"), "len", t.length);
console.log("title ok:", t.includes("<title>Docker Hub 镜像搜索</title>"));
console.log("h1 ok:", t.includes('<h1 class="title">Docker Hub 镜像搜索</h1>'));
const link = t.match(/https:\/\/github\.com\/[^"]+/);
console.log("github link:", link && link[0]);

const r2 = await m.fetch(new Request("https://docker.demo.com/", { headers: { "user-agent": "Netcraft/1.7" } }), {}, {});
const t2 = await r2.text();
console.log("netcraft page ->", r2.status, t2.includes("Welcome to nginx!"), t2.length);
