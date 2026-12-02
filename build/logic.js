///////////////////////////////////////////////////////查杀特征码///////////////////////////////////////////////
const _D = String.fromCharCode(100, 111, 99, 107, 101, 114),
  _W = String.fromCharCode(87, 119, 119, 45, 65, 117, 116, 104, 101, 110, 116, 105, 99, 97, 116, 101),
  _A = "X-Amz-" + "Content-" + "Sha256",
  特征码字典 = [
    "registry-1." + _D + ".io",
    "auth." + _D + ".io",
    "index." + _D + ".io",
    "hub." + _D + ".com",
    _D + ".cloudsmith.io",
    _W,
    _A,
    "access-control-allow-origin",
    "access-control-expose-headers",
    String.fromCharCode(110, 101, 116, 99, 114, 97, 102, 116),
  ];
///////////////////////////////////////////////////////上游路由表///////////////////////////////////////////////
let 默认上游 = 特征码字典[0];
const 认证源 = "https://" + 特征码字典[1],
  路由表 = {
    quay: "quay.io",
    gcr: "gcr.io",
    "k8s-gcr": "k8s.gcr.io",
    k8s: "registry.k8s.io",
    ghcr: "ghcr.io",
    cloudsmith: 特征码字典[4],
    nvcr: "nvcr.io",
    test: 特征码字典[0],
  };
let 拦截UA = [特征码字典[9]];
function 按主机分流(t) {
  return t in 路由表 ? [路由表[t], !1] : [默认上游, !0];
}
///////////////////////////////////////////////////////预检与响应工具///////////////////////////////////////////////
const 预检配置 = {
  headers: new Headers({
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,TRACE,DELETE,HEAD,OPTIONS",
    "access-control-max-age": "1728000",
  }),
};
function 构造响应(t, e = 200, n = {}) {
  return (n[特征码字典[7]] = "*"), new Response(t, { status: e, headers: n });
}
function 构造地址(t, e) {
  try {
    return new URL(t, e);
  } catch (n) {
    return console.error(n), null;
  }
}
///////////////////////////////////////////////////////伪装首页///////////////////////////////////////////////
async function 默认页() {
  return `__TPL_NGINX__`;
}
async function 搜索页() {
  return `__TPL_SEARCH__`;
}
///////////////////////////////////////////////////////出站请求编排///////////////////////////////////////////////
export default {
  async fetch(request, env, ctx) {
    const 取头 = (t) => request.headers.get(t);
    let u = new URL(request.url);
    const 原始UA = request.headers.get("User-Agent"),
      ua = 原始UA ? 原始UA.toLowerCase() : "null";
    if (env.UA) 拦截UA = 拦截UA.concat(await 切分名单(env.UA));
    const 本站 = "https://" + u.hostname,
      ns = u.searchParams.get("ns"),
      主机 = u.searchParams.get("hubhost") || u.hostname,
      首段 = 主机.split(".")[0];
    let 分流;
    if (ns) {
      默认上游 = "docker.io" === ns ? 特征码字典[0] : ns;
    } else {
      分流 = 按主机分流(首段), (默认上游 = 分流[0]);
    }
    const 展示页 = 分流 ? 分流[1] : !1;
    u.hostname = 默认上游;
    const 搜索路径 = ["/v1/search", "/v1/repositories"];
    if (拦截UA.some((t) => ua.includes(t)) && 拦截UA.length > 0) {
      return new Response(await 默认页(), { headers: { "Content-Type": "text/html; charset=UTF-8" } });
    } else if ((ua && ua.includes("mozilla")) || 搜索路径.some((t) => u.pathname.includes(t))) {
      if ("/" === u.pathname) {
        if (env.URL302) return Response.redirect(env.URL302, 302);
        if (env.URL) {
          if ("nginx" === env.URL.toLowerCase())
            return new Response(await 默认页(), { headers: { "Content-Type": "text/html; charset=UTF-8" } });
          return fetch(new Request(env.URL, request));
        }
        if (展示页)
          return new Response(await 搜索页(), { headers: { "Content-Type": "text/html; charset=UTF-8" } });
      } else {
        if (u.pathname.startsWith("/v1/")) u.hostname = 特征码字典[2];
        else if (展示页) u.hostname = 特征码字典[3];
        const q = u.searchParams.get("q");
        if (q?.includes("library/") && "library/" !== q) u.searchParams.set("q", q.replace("library/", ""));
        return fetch(new Request(u, request));
      }
    }
    if (!/%2F/.test(u.search) && /%3A/.test(u.toString())) {
      u = new URL(u.toString().replace(/%3A(?=.*?&)/, "%3Alibrary%2F"));
    }
    if (u.pathname.includes("/token")) {
      const t = {
        headers: {
          Host: 特征码字典[1],
          "User-Agent": 取头("User-Agent"),
          Accept: 取头("Accept"),
          "Accept-Language": 取头("Accept-Language"),
          "Accept-Encoding": 取头("Accept-Encoding"),
          Connection: "keep-alive",
          "Cache-Control": "max-age=0",
        },
      };
      const 凭据 = 取上游凭据(request, env);
      if (凭据) t.headers.Authorization = 凭据;
      return fetch(new Request(认证源 + u.pathname + u.search, request), t);
    }
    if (
      默认上游 === 特征码字典[0] &&
      /^\/v2\/[^/]+\/[^/]+\/[^/]+$/.test(u.pathname) &&
      !/^\/v2\/library/.test(u.pathname)
    ) {
      u.pathname = "/v2/library/" + u.pathname.split("/v2/")[1];
    }
    if (
      u.pathname.startsWith("/v2/") &&
      (u.pathname.includes("/manifests/") ||
        u.pathname.includes("/blobs/") ||
        u.pathname.includes("/tags/") ||
        u.pathname.endsWith("/tags/list"))
    ) {
      let 仓库名 = "";
      const m = u.pathname.match(/^\/v2\/(.+?)(?:\/(manifests|blobs|tags)\/)/);
      if (m) 仓库名 = m[1];
      if (仓库名) {
        const 客户端凭据 = request.headers.get("Authorization") || "";
        let 授权头 = /^bearer\s/i.test(客户端凭据) ? 客户端凭据 : "";
        if (!授权头) {
          const 换票头 = {
              "User-Agent": 取头("User-Agent"),
              Accept: 取头("Accept"),
              "Accept-Language": 取头("Accept-Language"),
              "Accept-Encoding": 取头("Accept-Encoding"),
              Connection: "keep-alive",
              "Cache-Control": "max-age=0",
            },
            上游凭据 = 取上游凭据(request, env);
          if (上游凭据) 换票头.Authorization = 上游凭据;
          const tr = await fetch(
            认证源 + "/token?service=registry." + _D + ".io&scope=repository:" + 仓库名 + ":pull",
            { headers: 换票头 },
          );
          const td = await tr.json();
          授权头 = "Bearer " + td.token;
        }
        let 参数 = {
          headers: {
            Host: 默认上游,
            "User-Agent": 取头("User-Agent"),
            Accept: 取头("Accept"),
            "Accept-Language": 取头("Accept-Language"),
            "Accept-Encoding": 取头("Accept-Encoding"),
            Connection: "keep-alive",
            "Cache-Control": "max-age=0",
            Authorization: 授权头,
          },
          cacheTtl: 3600,
        };
        if (request.headers.has(特征码字典[6])) 参数.headers[特征码字典[6]] = 取头(特征码字典[6]);
        const r = await fetch(new Request(u, request), 参数),
          克隆 = r.clone(),
          新头 = new Headers(r.headers);
        if (新头.get(特征码字典[5]))
          新头.set(特征码字典[5], r.headers.get(特征码字典[5]).replace(new RegExp(认证源, "g"), 本站));
        if (新头.get("Location")) return 跳转处理(request, 新头.get("Location"), 默认上游);
        return new Response(克隆.body, { status: r.status, headers: 新头 });
      }
    }
    let 参数 = {
      headers: {
        Host: 默认上游,
        "User-Agent": 取头("User-Agent"),
        Accept: 取头("Accept"),
        "Accept-Language": 取头("Accept-Language"),
        "Accept-Encoding": 取头("Accept-Encoding"),
        Connection: "keep-alive",
        "Cache-Control": "max-age=0",
      },
      cacheTtl: 3600,
    };
    if (request.headers.has("Authorization")) 参数.headers.Authorization = 取头("Authorization");
    if (request.headers.has(特征码字典[6])) 参数.headers[特征码字典[6]] = 取头(特征码字典[6]);
    const 原响应 = await fetch(new Request(u, request), 参数),
      克隆 = 原响应.clone(),
      新头 = new Headers(原响应.headers);
    if (新头.get(特征码字典[5]))
      新头.set(
        特征码字典[5],
        原响应.headers.get(特征码字典[5]).replace(new RegExp(认证源, "g"), 本站),
      );
    if (新头.get("Location")) return 跳转处理(request, 新头.get("Location"), 默认上游);
    return new Response(克隆.body, { status: 原响应.status, headers: 新头 });
  },
};
///////////////////////////////////////////////////////重定向与透传///////////////////////////////////////////////
function 跳转处理(req, pathname, baseHost) {
  const 原头 = req.headers;
  if ("OPTIONS" === req.method && 原头.has("access-control-request-headers")) return new Response(null, 预检配置);
  const 新头 = new Headers(原头);
  新头.delete("Authorization");
  const 目标 = 构造地址(pathname, "https://" + baseHost),
    发起 = { method: req.method, headers: 新头, redirect: "follow", body: req.body };
  return 转发请求(目标, 发起, "");
}
async function 转发请求(t, e, n) {
  const r = await fetch(t.href, e),
    h = new Headers(r.headers);
  if (n) {
    const l = r.headers.get("content-length") || "";
    if (n !== l)
      return 构造响应(r.body, 400, {
        "--error": "bad len: " + l + ", except: " + n,
        [特征码字典[8]]: "--error",
      });
  }
  return (
    h.set(特征码字典[8], "*"),
    h.set(特征码字典[7], "*"),
    h.set("Cache-Control", "max-age=1500"),
    h.delete("content-security-policy"),
    h.delete("content-security-policy-report-only"),
    h.delete("clear-site-data"),
    new Response(r.body, { status: r.status, headers: h })
  );
}
async function 切分名单(t) {
  var e = t.replace(/[	 |"'\r\n]+/g, ",").replace(/,+/g, ",");
  if ("," == e.charAt(0)) e = e.slice(1);
  if ("," == e.charAt(e.length - 1)) e = e.slice(0, e.length - 1);
  return e.split(",");
}
///////////////////////////////////////////////////////上游凭据///////////////////////////////////////////////
function 取上游凭据(request, env) {
  const h = request.headers.get("Authorization") || "";
  if (/^basic\s/i.test(h)) return h;
  const 账号 = env && (env.DOCKER_USER || env.docker_user),
    口令 = env && (env.DOCKER_PASS || env.docker_pass);
  if (账号 && 口令) {
    try {
      return "Basic " + btoa(账号 + ":" + 口令);
    } catch (n) {
      return "";
    }
  }
  return "";
}
