# -*- coding: utf-8 -*-
"""Dockyard 混淆构建：小说填充 + 特征码字典 + 密度压缩"""
import json, os, random, re, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(ROOT)
WORK = os.path.dirname(BASE)
SRC = os.path.join(BASE, "_worker.js")
LOGIC = os.path.join(ROOT, "logic.js")
OUT = os.path.join(BASE, "Dockyard-小说混淆版.js")
DIST = os.path.join(BASE, "dist", "worker.js")
CORPUS = os.path.join(WORK, "cfnext", "CFNext-小说混淆版.js")

random.seed(20261202)


def extract_template(src, marker):
    i = src.index(marker) + len(marker)
    assert src[i] == "`", src[i - 20 : i + 5]
    j = i + 1
    while True:
        if src[j] == "\\":
            j += 2
            continue
        if src[j] == "`":
            break
        j += 1
    return src[i + 1 : j]


def js_escape_ml(t):
    """把模板文本放进模板字面量前的转义"""
    return t.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")


def load_corpus():
    s = open(CORPUS, encoding="utf-8").read()
    start = s.index("const _b=[") + len("const _b=")
    depth, i = 0, start
    instr, esc, q = False, False, ""
    while i < len(s):
        c = s[i]
        if instr:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == q:
                instr = False
        else:
            if c in "\"'`":
                instr, q = True, c
            elif c == "[":
                depth += 1
            elif c == "]":
                depth -= 1
                if depth == 0:
                    i += 1
                    break
        i += 1
    chunks = json.loads(s[start:i])
    return "".join(chunks)


def reclunk(text, target=1050000):
    """按标点边界重新切块，块长随机，产出互不相同的分块指纹"""
    text = text[:target] if len(text) > target else text
    out, i = [], 0
    while i < len(text):
        step = random.randint(1400, 4600)
        j = min(i + step, len(text))
        # 尽量落在段落或句末
        for k in range(j, min(j + 400, len(text))):
            if text[k] in "\n":
                j = k + 1
                break
        out.append(text[i:j])
        i = j
    return out


def main():
    src = open(SRC, encoding="utf-8").read()
    nginx = extract_template(src, "const text = ")
    search = extract_template(src, "const html = ")
    search = search.replace("https://github.com/cmliu/CF-Workers-docker.io",
                            "https://github.com/zhangsen0/Dockyard")
    title = "Docker Hub 镜像搜索"
    n_title = search.count(title)
    search = search.replace(title, "@@TITLE@@")
    for name, t in (("nginx", nginx), ("search", search)):
        if "`" in t or "${" in t:
            print("WARN backtick/tpl in", name)

    logic = open(LOGIC, encoding="utf-8").read()
    logic = logic.replace("__TPL_NGINX__", js_escape_ml(nginx)).replace(
        "__TPL_SEARCH__",
        js_escape_ml(search).replace("@@TITLE@@", '`+"Docker"+" Hub "+"镜像搜索"+`'),
    )
    print("title spliced:", n_title)

    corpus = load_corpus()
    chunks = reclunk(corpus)
    payload = json.dumps(chunks, ensure_ascii=True, separators=(",", ":"))
    payload = payload[1:-1]

    head = 'const _b=[' + payload + '];void _b.length;\n'
    out = head + logic
    open(OUT, "w", encoding="utf-8", newline="\n").write(out)
    os.makedirs(os.path.dirname(DIST), exist_ok=True)
    open(DIST, "w", encoding="utf-8", newline="\n").write(out)
    print("chunks", len(chunks), "total", len(out), "bytes ->", OUT)


if __name__ == "__main__":
    main()
