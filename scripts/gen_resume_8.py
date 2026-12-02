# -*- coding: utf-8 -*-
"""批量生成 8 套不同风格的简历模板 docx。"""
import os
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

FONT = "微软雅黑"
DARK = "222222"
GREY = "595959"
OUTDIR = "/workspace/简历模板包"

INTENT_DEFAULT = "求职意向：产品运营 / 用户运营"
CONTACT = "电话 138-0000-0000　｜　邮箱 zhangming@example.com　｜　现居 上海　｜　到岗 随时"


def set_run(run, size=10.5, bold=False, color=DARK, name=FONT):
    run.font.name = name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    for a in ("w:eastAsia", "w:ascii", "w:hAnsi"):
        rFonts.set(qn(a), name)


def para(c, after=4, before=0, indent=None, line=1.15):
    p = c.add_paragraph()
    pf = p.paragraph_format
    pf.space_after = Pt(after)
    pf.space_before = Pt(before)
    pf.line_spacing = line
    if indent is not None:
        pf.left_indent = Cm(indent)
    return p


def section(c, title, accent, size=12):
    p = para(c, after=4, before=8)
    set_run(p.add_run(title), size=size, bold=True, color=accent)
    pPr = p._p.get_or_add_pPr()
    pbdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "2")
    bottom.set(qn("w:color"), accent)
    pbdr.append(bottom)
    pPr.append(pbdr)


def bullet(c, text, size=10.5, after=2):
    p = para(c, after=after)
    set_run(p.add_run("· " + text), size=size)


def entry(c, left, right, size=11):
    p = para(c, after=2, before=4)
    p.paragraph_format.tab_stops.add_tab_stop(Cm(6.8 if c is not None and False else 16.8), WD_TAB_ALIGNMENT.RIGHT)
    set_run(p.add_run(left), size=size, bold=True)
    set_run(p.add_run("\t" + right), size=size - 1, color=GREY)


def shade(cell, color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)
    tcPr.append(shd)


def no_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement("w:" + edge)
        e.set(qn("w:val"), "none")
        borders.append(e)
    tblPr.append(borders)


def set_margins(doc, top=1.6, bottom=1.6, left=2.0, right=2.0):
    for s in doc.sections:
        s.top_margin = Cm(top)
        s.bottom_margin = Cm(bottom)
        s.left_margin = Cm(left)
        s.right_margin = Cm(right)


# ---- 内容块 ----
def body_blocks(c, accent, size=10.5, labels=None, compact=False):
    L = labels or dict(a="个人优势", b="工作经历", c="项目经历", d="教育背景", e="技能证书")
    sa = 2 if not compact else 1
    section(c, L["a"], accent)
    for t in ["3 年互联网运营经验，熟悉用户增长、活动策划与数据复盘全流程。",
              "擅长用数据驱动决策，主导活动 ROI 提升 40%。",
              "跨部门协作能力强，能独立推动项目从 0 到 1 落地。"]:
        bullet(c, t, size=size, after=sa)
    section(c, L["b"], accent)
    entry(c, "XX 科技有限公司　|　产品运营", "2022.06 — 至今", size=size + 0.5)
    for t in ["负责 App 用户增长，搭建裂变活动体系，新增用户环比 +65%。",
              "独立策划 12 场线上活动，单场最高带动 GMV 80 万。",
              "搭建数据看板，运营复盘效率提升 50%。"]:
        bullet(c, t, size=size, after=sa)
    entry(c, "YY 网络公司　|　运营专员", "2020.07 — 2022.05", size=size + 0.5)
    for t in ["负责社群运营，管理 20+ 用户社群，活跃度稳定在 35%。",
              "产出内容选题与文案，单篇最高阅读 10 万+。"]:
        bullet(c, t, size=size, after=sa)
    section(c, L["c"], accent)
    entry(c, "App 拉新裂变项目　|　项目负责人", "2023.03 — 2023.08", size=size + 0.5)
    for t in ["统筹产品、设计、开发三方资源，2 个月完成功能上线。",
              "通过老带新 + 任务奖励机制，获客成本下降 30%。"]:
        bullet(c, t, size=size, after=sa)
    section(c, L["d"], accent)
    entry(c, "XX 大学　|　市场营销（本科）", "2016.09 — 2020.06", size=size + 0.5)
    bullet(c, "主修课程：市场营销、消费者行为学、数据分析。", size=size, after=sa)
    section(c, L["e"], accent)
    for t in ["熟练掌握 Excel / SQL / GA 数据分析工具。",
              "英语 CET-6，可熟练读写英文资料。",
              "持有 XX 运营相关认证证书。"]:
        bullet(c, t, size=size, after=sa)


def intro(doc, name, intent, contact, accent, name_size=24):
    p = para(doc, after=2)
    set_run(p.add_run(name), size=name_size, bold=True, color=accent)
    p = para(doc, after=2)
    set_run(p.add_run(intent), size=11, bold=True, color=DARK)
    p = para(doc, after=6)
    set_run(p.add_run(contact), size=10, color=GREY)


def band(doc, name, intent, contact, accent):
    t = doc.add_table(rows=1, cols=1)
    no_borders(t)
    cell = t.cell(0, 0)
    shade(cell, accent)
    cell.width = Cm(17)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(2)
    set_run(p.add_run(name), size=24, bold=True, color="FFFFFF")
    p2 = cell.add_paragraph()
    p2.paragraph_format.space_after = Pt(2)
    set_run(p2.add_run(intent), size=11, bold=True, color="FFFFFF")
    p3 = cell.add_paragraph()
    p3.paragraph_format.space_after = Pt(2)
    set_run(p3.add_run(contact), size=9.5, color="D9E1F2")
    # 段落间距
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def twocol(doc, accent):
    t = doc.add_table(rows=1, cols=2)
    no_borders(t)
    left, right = t.cell(0, 0), t.cell(0, 1)
    left.width = Cm(10.5)
    right.width = Cm(6.5)
    # 左栏
    section(left, "工作经历", accent)
    entry(left, "XX 科技　|　产品运营", "2022.06 — 至今")
    for x in ["负责 App 用户增长，新增用户环比 +65%。",
              "策划 12 场活动，单场最高带动 GMV 80 万。",
              "搭建数据看板，复盘效率提升 50%。"]:
        bullet(left, x)
    entry(left, "YY 网络　|　运营专员", "2020.07 — 2022.05")
    for x in ["管理 20+ 社群，活跃度稳定在 35%。",
              "单篇内容最高阅读 10 万+。"]:
        bullet(left, x)
    section(left, "项目经历", accent)
    entry(left, "拉新裂变项目　|　负责人", "2023.03 — 2023.08")
    bullet(left, "统筹三方资源，2 个月上线，获客成本降 30%。")
    # 右栏
    section(right, "个人优势", accent)
    for x in ["3 年运营经验", "数据驱动决策", "独立推项目"]:
        bullet(right, x)
    section(right, "教育背景", accent)
    entry(right, "XX 大学　|　本科", "2016—2020")
    bullet(right, "市场营销")
    section(right, "技能证书", accent)
    for x in ["Excel / SQL / GA", "英语 CET-6", "运营相关认证"]:
        bullet(right, x)


def footer_note(doc, text):
    p = para(doc, before=10)
    set_run(p.add_run(text), size=9, color="999999")


# ---- 8 套配置 ----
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

os.makedirs(OUTDIR, exist_ok=True)

for key, accent, variant, intent in S:
    doc = Document()
    if variant == "compact":
        set_margins(doc, 1.4, 1.4, 1.8, 1.8)
    else:
        set_margins(doc)

    if variant == "band":
        band(doc, "张 明", intent, CONTACT, accent)
    else:
        intro(doc, "张 明", intent, CONTACT, accent)

    if variant == "twocol":
        twocol(doc, accent)
    elif variant == "bilingual":
        labels = dict(a="个人优势 / STRENGTHS", b="工作经历 / EXPERIENCE",
                      c="项目经历 / PROJECTS", d="教育背景 / EDUCATION", e="技能证书 / SKILLS")
        body_blocks(doc, accent, labels=labels)
    elif variant == "compact":
        body_blocks(doc, accent, size=10, compact=True)
    else:
        body_blocks(doc, accent)

    footer_note(doc, "示例模板 · 文字均可替换，排版自动保持")
    path = os.path.join(OUTDIR, key + ".docx")
    doc.save(path)
    print("saved:", path)

print("total:", len(S))
