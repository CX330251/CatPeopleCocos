#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
catPeople → Cocos Creator 3.8.8 阶段 1：SVG 批量转 PNG

规则（与 assets/manifest.js 对齐）：
  icons[<key>].file              -> art/icons/<key>.png                  64×64
  cats[<catID>].expressions[e]   -> art/cats/<catID>/<e>.png           512×512（四表情共用同一取景）
  decor[<key>].file（非背景）     -> art/decor/<key>.png                256×256
  backgrounds[<key>].file        -> art/backgrounds/<key>.png          1024×1280
  ↑ manifest.decor 里 b01 指向 bg/home-room.svg，与 backgrounds.home 是同一张图，只导出一次 home.png

用法：
  python3 tools/svg2png.py                 # 默认输出到 catPeopleCocos/assets/resources/art
  python3 tools/svg2png.py --out /tmp/art  # 输出到别处（预演/自测用）
  python3 tools/svg2png.py --only icons    # 只跑某一组（icons/cats/decor/backgrounds）
"""
import argparse
import html
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

DEFAULT_SRC = "/Users/mt/catPeople"
DEFAULT_OUT = "/Users/mt/catPeopleCocos/assets/resources/art"
CHROME_DEFAULT = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# 目标规格（与截图里的要求、manifest 注释一致）
ICON_SIZE = 64        # 逻辑 32，@2x
CAT_SIZE = 512
DECOR_SIZE = 256
BG_SIZE = (1024, 1280)


def find_chrome():
    cands = [
        CHROME_DEFAULT,
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    ]
    for c in cands:
        if pathlib.Path(c).exists():
            return c
    return None


def chrome_run(chrome, profile_dir, args):
    cmd = [chrome, "--headless=new", "--disable-gpu", "--no-sandbox",
           "--hide-scrollbars", "--user-data-dir=" + str(profile_dir)] + args
    return subprocess.run(cmd, capture_output=True, text=True, timeout=120)


def load_manifest(src_root, chrome, tmp):
    """用 Chrome 执行 manifest.js，拿页面里真正看到的 window.ArtManifest。"""
    probe = tmp / "manifest_probe.html"
    manifest_url = (src_root / "assets" / "manifest.js").as_uri()
    probe.write_text(
        '<!doctype html><html><head><meta charset="utf-8"></head><body>'
        '<pre id="out"></pre><script src="' + manifest_url + '"></script>'
        '<script>document.getElementById("out").textContent=JSON.stringify(window.ArtManifest)</script>'
        '</body></html>',
        encoding="utf-8",
    )
    r = chrome_run(chrome, tmp / "profile-probe",
                   ["--virtual-time-budget=2000", "--dump-dom", probe.as_uri()])
    m = re.search(r'<pre id="out">(.*?)</pre>', r.stdout, re.S)
    if not m:
        raise RuntimeError("无法从 manifest.js 读取 window.ArtManifest（Chrome 输出异常）\n" + r.stderr[-800:])
    return json.loads(html.unescape(m.group(1)))


def wrapper_html(src_svg, mode, w, h):
    """mode: contain-center / contain-bottom / fill

    注意：Chrome headless 的“窗口尺寸”和页面视口尺寸不一定相等（实测 256×256 的窗口，
    页面 innerWidth/innerHeight 可能是 500×113）。所以这里必须用**显式像素**写死
    html/body/img 的宽高，不能用 100%，否则 object-fit 会按错误的视口居中，导出图被裁掉一半。
    """
    if mode == "contain-bottom":
        css = "object-fit:contain;object-position:center bottom;"
    elif mode == "fill":
        css = "object-fit:fill;object-position:center center;"
    else:
        css = "object-fit:contain;object-position:center center;"
    return (
        '<!doctype html><html><head><meta charset="utf-8"><style>'
        'html,body{margin:0;padding:0;width:%dpx;height:%dpx;background:transparent;overflow:hidden}'
        'img{position:absolute;left:0;top:0;width:%dpx;height:%dpx;display:block;%s}'
        '</style></head><body><img src="%s"></body></html>'
    ) % (w, h, w, h, css, src_svg.as_uri())


def build_jobs(manifest, src_root):
    assets = src_root / "assets"
    jobs = []

    for key, row in manifest.get("icons", {}).items():
        jobs.append(dict(
            group="icons", key=key, rel_out=f"icons/{key}.png",
            src=assets / row["file"], w=ICON_SIZE, h=ICON_SIZE,
            mode="contain-center",
        ))

    for cat_id, row in manifest.get("cats", {}).items():
        base = row.get("dir", f"cats/{cat_id}/")
        src_w = int(row.get("w", CAT_SIZE))
        src_h = int(row.get("h", CAT_SIZE))
        for expr, filename in row.get("expressions", {}).items():
            jobs.append(dict(
                group="cats", key=f"{cat_id}/{expr}", rel_out=f"cats/{cat_id}/{expr}.png",
                src=assets / base / filename, w=src_w, h=src_h,
                mode="contain-bottom",
            ))

    bg_files = {row.get("file") for row in manifest.get("backgrounds", {}).values() if row.get("file")}
    for key, row in manifest.get("decor", {}).items():
        if row.get("file") in bg_files:
            continue  # b01 与 backgrounds.home 同一文件，背景段导出
        jobs.append(dict(
            group="decor", key=key, rel_out=f"decor/{key}.png",
            src=assets / row["file"], w=int(row.get("w", DECOR_SIZE)), h=int(row.get("h", DECOR_SIZE)),
            mode="contain-center",
        ))

    for key, row in manifest.get("backgrounds", {}).items():
        w, h = row.get("w", BG_SIZE[0]), row.get("h", BG_SIZE[1])
        jobs.append(dict(
            group="backgrounds", key=key, rel_out=f"backgrounds/{key}.png",
            src=assets / row["file"], w=int(w), h=int(h),
            mode="fill",
        ))
    return jobs


def render_one(chrome, profile_dir, tmp, job, out_root):
    src = pathlib.Path(job["src"])
    out = out_root / job["rel_out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    if not src.exists():
        raise FileNotFoundError(f"源 SVG 不存在: {src}")
    wrap = tmp / "wrap.html"
    wrap.write_text(wrapper_html(src, job["mode"], job["w"], job["h"]), encoding="utf-8")
    if out.exists():
        out.unlink()
    args = [
        "--default-background-color=00000000",
        "--force-device-scale-factor=1",
        "--window-size=%d,%d" % (job["w"], job["h"]),
        "--screenshot=" + str(out),
        wrap.as_uri(),
    ]
    last_err = ""
    for attempt in range(2):
        try:
            r = chrome_run(chrome, profile_dir, args)
            last_err = (r.stderr or "")[-400:]
        except subprocess.TimeoutExpired:
            last_err = "Chrome 超时"
        if out.exists() and out.stat().st_size > 0:
            return out
        time.sleep(0.5)
    raise RuntimeError(f"渲染失败: {src}\n{last_err}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--chrome", default=find_chrome())
    ap.add_argument("--only", default="", help="icons / cats / decor / backgrounds，逗号分隔")
    ap.add_argument("--report", default="", help="把转换清单写到指定 JSON 文件（可选）")
    args = ap.parse_args()

    src_root = pathlib.Path(args.src).expanduser()
    out_root = pathlib.Path(args.out).expanduser()
    chrome = args.chrome
    if not chrome or not pathlib.Path(chrome).exists():
        sys.exit("找不到 Chrome，可用 --chrome 指定路径")
    if not (src_root / "assets" / "manifest.js").exists():
        sys.exit(f"找不到 {src_root}/assets/manifest.js")

    tmp = pathlib.Path(tempfile.mkdtemp(prefix="catpeople_svg_"))
    profile = tmp / "profile"
    profile.mkdir()
    try:
        manifest = load_manifest(src_root, chrome, tmp)
        jobs = build_jobs(manifest, src_root)
        allowed = {g.strip() for g in args.only.split(",") if g.strip()}
        todo = [j for j in jobs if not allowed or j["group"] in allowed]

        # 覆盖度自检：manifest 应正好覆盖 assets 下全部 SVG（防止漏图/多图）
        all_svgs = {p.resolve() for p in (src_root / "assets").rglob("*.svg")}
        manifest_svgs = {pathlib.Path(j["src"]).resolve() for j in jobs}
        missing = sorted(str(p.relative_to(src_root)) for p in all_svgs - manifest_svgs)
        extra = sorted(str(p.relative_to(src_root)) for p in manifest_svgs - all_svgs)
        print(f"manifest 任务 {len(jobs)} 个；assets 下 SVG {len(all_svgs)} 个")
        if missing:
            print("  [提醒] 未被 manifest 引用的 SVG：" + ", ".join(missing))
        if extra:
            print("  [错误] manifest 指向但不存在的 SVG：" + ", ".join(extra))
            sys.exit(1)

        t0 = time.time()
        for i, job in enumerate(todo, 1):
            out = render_one(chrome, profile, tmp, job, out_root)
            print(f"[{i:02d}/{len(todo)}] {job['rel_out']:<34} {job['w']}×{job['h']}  <- {job['src'].name}")
        print(f"完成 {len(todo)} 张，用时 {time.time() - t0:.1f}s，输出：{out_root}")

        if args.report:
            report = [dict(group=j["group"], key=j["key"], out=j["rel_out"], w=j["w"], h=j["h"],
                           src=str(pathlib.Path(j["src"]).relative_to(src_root))) for j in jobs]
            pathlib.Path(args.report).write_text(
                json.dumps({"generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"), "jobs": report},
                           ensure_ascii=False, indent=2), encoding="utf-8")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
