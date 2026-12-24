#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
阶段 1 抽查脚本：对转换出的 PNG 做自动体检

检查项：
  1) 尺寸是否等于规格（icons 64×64 / cats 512×512 / decor 256×256 / backgrounds 1024×1280）
  2) 透明通道：图标/猫/装饰必须是 RGBA 且有透明像素；背景必须完全不透明
  3) 渐变：采样内容区颜色数，渐变图应当远多于纯色阈值（>= 60 种），防止渐变被压成纯色
  4) 猫四表情取景一致：同一只猫四张图的 alpha 包围盒必须完全相同（trim 后尺寸一致）
  5) 源 SVG 里的 <use> / url(#id) 引用检查：记录引用数，导出后核对数量为 0 或全部可解析

用法：python3 tools/qa_art.py --art <art目录> --src /Users/mt/catPeople
"""
import argparse
import pathlib
import re
import struct
import sys
import zlib

SPEC = {"icons": (64, 64), "cats": (512, 512), "decor": (256, 256), "backgrounds": (1024, 1280)}


def decode_png(p):
    d = p.read_bytes()
    assert d[:8] == b"\x89PNG\r\n\x1a\n", "不是 PNG: " + str(p)
    pos = 8
    idat = b""
    w = h = bd = ct = None
    while pos < len(d):
        ln = struct.unpack(">I", d[pos:pos + 4])[0]
        typ = d[pos + 4:pos + 8]
        data = d[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b"IHDR":
            w, h, bd, ct, _, _, il = struct.unpack(">IIBBBBB", data)
        elif typ == b"IDAT":
            idat += data
        elif typ == b"IEND":
            break
    assert bd == 8 and il == 0, f"不支持的 PNG 位深/隔行: {p}"
    ch = {0: 1, 2: 3, 4: 2, 6: 4}[ct]
    raw = zlib.decompress(idat)
    stride = w * ch
    prev = bytearray(stride)
    rows = []
    p0 = 0
    for _ in range(h):
        f = raw[p0]
        p0 += 1
        line = bytearray(raw[p0:p0 + stride])
        p0 += stride
        if f == 1:
            for i in range(ch, stride):
                line[i] = (line[i] + line[i - ch]) & 255
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                b = prev[i]
                c = prev[i - ch] if i >= ch else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
        rows.append(line)
        prev = line
    return w, h, ch, rows


def analyze(path):
    w, h, ch, rows = decode_png(path)
    transparent = 0
    minx, miny, maxx, maxy = w, h, -1, -1
    colors = set()
    step = max(1, min(w, h) // 128)
    for y in range(h):
        r = rows[y]
        for x in range(w):
            if ch == 4:
                a = r[x * 4 + 3]
            else:
                a = 255
            if a < 8:
                transparent += 1
            else:
                if x < minx:
                    minx = x
                if x > maxx:
                    maxx = x
                if y < miny:
                    miny = y
                if y > maxy:
                    maxy = y
            if (x % step == 0 and y % step == 0) and a >= 8:
                colors.add(bytes(r[x * ch:x * ch + 3]))
    return dict(w=w, h=h, ch=ch, transparent=transparent, bbox=(minx, miny, maxx, maxy), colors=len(colors),
                rows=rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--art", required=True)
    ap.add_argument("--src", default="/Users/mt/catPeople")
    args = ap.parse_args()
    art = pathlib.Path(args.art)
    fails = []
    cat_boxes = {}
    for p in sorted(art.rglob("*.png")):
        rel = p.relative_to(art)
        group = rel.parts[0]
        info = analyze(p)
        w, h = info["w"], info["h"]
        if (w, h) != SPEC[group]:
            fails.append(f"{rel}: 尺寸 {w}x{h} != {SPEC[group]}")
        if group == "backgrounds":
            if info["ch"] != 3 or info["transparent"] != 0:
                fails.append(f"{rel}: 背景应不透明 (ch={info['ch']}, 透明像素={info['transparent']})")
        else:
            if info["ch"] != 4:
                fails.append(f"{rel}: 缺少 alpha 通道 (ch={info['ch']})")
            elif info["transparent"] == 0:
                fails.append(f"{rel}: 没有任何透明像素，取景/背景可能不对")
            if info["colors"] < 60:
                fails.append(f"{rel}: 颜色数只有 {info['colors']}，渐变可能丢失")
            # 取景检查：四条边必须全透明（内容不能贴边/被裁），否则说明 object-fit 把画面切掉了
            rows = info["rows"]
            h, w = info["h"], info["w"]
            edge_alpha = 0
            for x in range(w):
                edge_alpha = max(edge_alpha, rows[0][x * 4 + 3], rows[h - 1][x * 4 + 3])
            for y in range(h):
                edge_alpha = max(edge_alpha, rows[y][3], rows[y][(w - 1) * 4 + 3])
            if edge_alpha > 8:
                fails.append(f"{rel}: 内容贴到图片边缘 (edge alpha={edge_alpha})，取景被裁切")
        if group == "cats":
            cat_boxes.setdefault(rel.parts[1], {})[rel.stem] = info["bbox"]
        print(f"{str(rel):<32} {w}x{h} ch={info['ch']} 透明 {info['transparent'] * 100.0 / (w * h):5.1f}% "
              f"颜色 {info['colors']:>5} bbox {info['bbox']}")

    for cat, boxes in cat_boxes.items():
        if len(boxes) != 4:
            fails.append(f"猫 {cat}: 表情数 {len(boxes)} != 4")
        uniq = set(boxes.values())
        if len(uniq) != 1:
            fails.append(f"猫 {cat}: 四表情 bbox 不一致 {boxes}")

    svg_use = 0
    svg_grad = 0
    svg_bad_ref = []
    for p in (pathlib.Path(args.src) / "assets").rglob("*.svg"):
        s = p.read_text(encoding="utf-8", errors="ignore")
        svg_use += len(re.findall(r"<use\b", s))
        svg_grad += len(re.findall(r"<(linearGradient|radialGradient)\b", s))
        ids = set(re.findall(r'\bid="([^"]+)"', s))
        for ref in re.findall(r"url\(#([^)]+)\)", s):
            if ref not in ids:
                svg_bad_ref.append(f"{p.name}: url(#{ref}) 无对应 id")
    print(f"\n源 SVG：<use> {svg_use} 处，渐变定义 {svg_grad} 处，坏引用 {len(svg_bad_ref)} 处")
    if svg_bad_ref:
        fails.extend(svg_bad_ref)

    print("\n结果：" + ("全部通过 ✅" if not fails else f"{len(fails)} 项未通过 ❌"))
    for f in fails:
        print("  - " + f)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
