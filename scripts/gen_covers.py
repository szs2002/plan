# -*- coding: utf-8 -*-
"""按 8 套简历配色生成 8 个 HTML 预览页（用于截图做闲鱼封面图）。"""
import os

OUTDIR = "/workspace/简历模板包/封面"
os.makedirs(OUTDIR, exist_ok=True)

NAME = "张 明"
CONTACT = "电话 138-0000-0000　｜　邮箱 zhangming@example.com　｜　现居 上海　｜　到岗 随时"

CSS = """
:root{--accent:__ACCENT__;--dark:#222;--grey:#595959;}
*{box-sizing:border-box;margin:0;padding:0;}
body{background:#e9edf2;font-family:"Microsoft YaHei","PingFang SC",sans-serif;padding:40px;display:flex;justify-content:center;}
.paper{width:794px;min-height:1123px;background:#fff;box-shadow:0 8px 40px rgba(0,0,0,.18);padding:64px 72px;}
.paper.compact{padding:48px 56px;}
.name{font-size:40px;font-weight:800;color:var(--accent);letter-spacing:6px;}
.intent{font-size:17px;font-weight:700;color:var(--dark);margin-top:6px;}
.contact{font-size:14px;color:var(--grey);margin-top:8px;padding-bottom:18px;border-bottom:2px solid var(--accent);}
.band{background:var(--accent);border-radius:6px;padding:26px 32px;margin-bottom:22px;}
.band .name{color:#fff;letter-spacing:8px;}
.band .intent{color:#fff;font-size:16px;margin-top:8px;}
.band .contact{color:#dbe3f1;border:none;padding:0;margin-top:8px;}
h2{font-size:19px;color:var(--accent);margin:24px 0 10px;padding-bottom:6px;border-bottom:1.5px solid var(--accent);}
.row{display:flex;justify-content:space-between;font-size:15px;font-weight:700;color:var(--dark);margin-top:12px;}
.row .time{font-weight:400;color:var(--grey);font-size:13px;}
li{font-size:14px;color:#333;margin:6px 0;list-style:none;padding-left:16px;position:relative;line-height:1.6;}
li::before{content:"·";position:absolute;left:2px;color:var(--accent);font-weight:900;}
.cols{display:grid;grid-template-columns:1.55fr 1fr;gap:34px;}
.note{margin-top:34px;font-size:12px;color:#999;border-top:1px dashed #ccc;padding-top:12px;}
.paper.compact h2{margin:16px 0 6px;}
.paper.compact li{font-size:13px;margin:3px 0;}
.paper.compact .row{margin-top:8px;}
"""

HTML = """<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>__TITLE__</title>
<style>__CSS__</style></head><body>
__PAPER__
</body></html>"""


def blocks_html(items):
    out = []
    for it in items:
        if it[0] == "h":
            out.append('<h2>%s</h2>' % it[1])
        elif it[0] == "entry":
            out.append('<div class="row"><span>%s</span><span class="time">%s</span></div>' % (it[1], it[2]))
        else:
            out.append('<li>%s</li>' % it[1])
    return "\n".join(out)


INTRO = """
<div class="name">%s</div>
<div class="intent">__INTENT__</div>
<div class="contact">%s</div>""" % (NAME, CONTACT)


def make(key, accent, variant, intent, title):
    a, b, c, d, e = "个人优势", "工作经历", "项目经历", "教育背景", "技能证书"
    if variant == "bilingual":
        a, b, c, d, e = ("个人优势 / STRENGTHS", "工作经历 / EXPERIENCE",
                         "项目经历 / PROJECTS", "教育背景 / EDUCATION", "技能证书 / SKILLS")
    strengths = [("h", a),
                 ("b", "3 年互联网运营经验，熟悉用户增长、活动策划与数据复盘全流程。"),
                 ("b", "擅长用数据驱动决策，主导活动 ROI 提升 40%。"),
                 ("b", "跨部门协作能力强，能独立推动项目从 0 到 1 落地。")]
    job = [("h", b),
           ("entry", "XX 科技有限公司　|　产品运营", "2022.06 — 至今"),
           ("b", "负责 App 用户增长，搭建裂变活动体系，新增用户环比 +65%。"),
           ("b", "独立策划 12 场线上活动，单场最高带动 GMV 80 万。"),
           ("b", "搭建数据看板，运营复盘效率提升 50%。"),
           ("entry", "YY 网络公司　|　运营专员", "2020.07 — 2022.05"),
           ("b", "负责社群运营，管理 20+ 用户社群，活跃度稳定在 35%。"),
           ("b", "产出内容选题与文案，单篇最高阅读 10 万+。")]
    proj = [("h", c),
            ("entry", "App 拉新裂变项目　|　项目负责人", "2023.03 — 2023.08"),
            ("b", "统筹产品、设计、开发三方资源，2 个月完成功能上线。"),
            ("b", "通过老带新 + 任务奖励机制，获客成本下降 30%。")]
    edu = [("h", d),
           ("entry", "XX 大学　|　市场营销（本科）", "2016.09 — 2020.06"),
           ("b", "主修课程：市场营销、消费者行为学、数据分析。")]
    skill = [("h", e),
             ("b", "熟练掌握 Excel / SQL / GA 数据分析工具。"),
             ("b", "英语 CET-6，可熟练读写英文资料。"),
             ("b", "持有 XX 运营相关认证证书。")]

    cls = "paper compact" if variant == "compact" else "paper"
    if variant == "band":
        header = ('<div class="band"><div class="name">%s</div>'
                  '<div class="intent">__INTENT__</div>'
                  '<div class="contact">%s</div></div>') % (NAME, CONTACT)
    else:
        header = INTRO
    header = header.replace("__INTENT__", intent)

    if variant == "twocol":
        left = blocks_html(job + proj)
        right = blocks_html(strengths + edu + skill)
        inner = header + ('<div class="cols"><div>%s</div><div>%s</div></div>' % (left, right))
    else:
        inner = header + blocks_html(strengths + job + proj + edu + skill)

    paper = '<div class="%s">\n%s\n<div class="note">示例模板 · 文字均可替换，排版自动保持</div>\n</div>' % (cls, inner)
    html = (HTML.replace("__CSS__", CSS.replace("__ACCENT__", accent))
                .replace("__TITLE__", title)
                .replace("__PAPER__", paper))
    path = os.path.join(OUTDIR, key + ".html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    print("saved:", path)


S = [
    ("01_简约商务_通用", "2F5496", "normal", "求职意向：行政 / 财务 / 综合管理"),
    ("02_技术极简_程序员", "0F766E", "normal", "求职意向：后端开发 / 软件测试"),
    ("03_创意设计_运营", "C2410C", "normal", "求职意向：视觉设计 / 新媒体运营"),
    ("04_应届校招_无经验", "15803D", "normal", "求职意向：管理培训生 / 校园招聘"),
    ("05_深色高端_管理岗", "111827", "band", "求职意向：运营经理 / 团队管理"),
    ("06_单页精炼_社招跳槽", "374151", "compact", "求职意向：产品运营 / 用户增长"),
    ("07_双栏密集_经历多", "1D4ED8", "twocol", "求职意向：高级运营 / 项目管理"),
    ("08_中英双语_外企", "7C3AED", "bilingual", "求职意向：Marketing | Objective: Marketing Specialist"),
]

for i, (key, accent, variant, intent) in enumerate(S, 1):
    make(key, accent, variant, intent, "简历模板封面 %02d - %s" % (i, key))

print("done:", len(S))
