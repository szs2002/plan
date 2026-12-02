# -*- coding: utf-8 -*-
"""生成一份可编辑的简历模板 docx（简约商务风）。"""
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

ACCENT = "2F5496"      # 主色（深蓝灰）
DARK = "222222"
GREY = "595959"
FONT = "微软雅黑"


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
    rFonts.set(qn("w:eastAsia"), name)
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)


def para(doc, space_after=4, space_before=0, align=None):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.space_after = Pt(space_after)
    pf.space_before = Pt(space_before)
    pf.line_spacing = 1.15
    if align is not None:
        p.alignment = align
    return p


def section(doc, title):
    p = para(doc, space_after=4, space_before=8)
    r = p.add_run(title)
    set_run(r, size=12, bold=True, color=ACCENT)
    pPr = p._p.get_or_add_pPr()
    pbdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "2")
    bottom.set(qn("w:color"), ACCENT)
    pbdr.append(bottom)
    pPr.append(pbdr)
    return p


def bullet(doc, text, sub=False):
    p = para(doc, space_after=2)
    if sub:
        p.paragraph_format.left_indent = Cm(0.75)
    r = p.add_run(("· " if not sub else "- ") + text)
    set_run(r, size=10.5, color=DARK)
    return p


def entry(doc, left, right):
    """公司/学校 + 右侧时间。"""
    p = para(doc, space_after=2, space_before=4)
    p.paragraph_format.tab_stops.add_tab_stop(Cm(17), WD_TAB_ALIGNMENT.RIGHT)
    r = p.add_run(left)
    set_run(r, size=11, bold=True, color=DARK)
    r2 = p.add_run("\t" + right)
    set_run(r2, size=10, color=GREY)
    return p


doc = Document()

# 页边距
for s in doc.sections:
    s.top_margin = Cm(1.6)
    s.bottom_margin = Cm(1.6)
    s.left_margin = Cm(2.0)
    s.right_margin = Cm(2.0)

# 姓名
p = para(doc, space_after=2)
r = p.add_run("张 明")
set_run(r, size=24, bold=True, color=ACCENT)

# 求职意向
p = para(doc, space_after=2)
r = p.add_run("求职意向：产品运营 / 用户运营")
set_run(r, size=11, bold=True, color=DARK)

# 联系方式
p = para(doc, space_after=6)
r = p.add_run("电话 138-0000-0000　｜　邮箱 zhangming@example.com　｜　现居 上海　｜　到岗 随时")
set_run(r, size=10, color=GREY)

section(doc, "个人优势")
bullet(doc, "3 年互联网运营经验，熟悉用户增长、活动策划与数据复盘全流程。")
bullet(doc, "擅长用数据驱动决策，主导活动 ROI 提升 40%。")
bullet(doc, "跨部门协作能力强，能独立推动项目从 0 到 1 落地。")

section(doc, "工作经历")
entry(doc, "XX 科技有限公司　|　产品运营", "2022.06 — 至今")
bullet(doc, "负责 App 用户增长，搭建裂变活动体系，新增用户环比 +65%。")
bullet(doc, "独立策划 12 场线上活动，单场最高带动 GMV 80 万。")
bullet(doc, "搭建数据看板，运营复盘效率提升 50%。")
entry(doc, "YY 网络公司　|　运营专员", "2020.07 — 2022.05")
bullet(doc, "负责社群运营，管理 20+ 用户社群，活跃度稳定在 35%。")
bullet(doc, "产出内容选题与文案，单篇最高阅读 10 万+。")

section(doc, "项目经历")
entry(doc, "App 拉新裂变项目　|　项目负责人", "2023.03 — 2023.08")
bullet(doc, "统筹产品、设计、开发三方资源，2 个月完成功能上线。")
bullet(doc, "通过老带新 + 任务奖励机制，获客成本下降 30%。")

section(doc, "教育背景")
entry(doc, "XX 大学　|　市场营销（本科）", "2016.09 — 2020.06")
bullet(doc, "主修课程：市场营销、消费者行为学、数据分析。")

section(doc, "技能证书")
bullet(doc, "熟练掌握 Excel / SQL / GA 数据分析工具。")
bullet(doc, "英语 CET-6，可熟练读写英文资料。")
bullet(doc, "持有 XX 运营相关认证证书。")

# 页脚提示（交付时删掉）
p = para(doc, space_before=10)
r = p.add_run("【使用说明：把括号内的示例文字替换成你自己的内容即可，排版会自动保持。】")
set_run(r, size=9, color=GREY)

out = "/workspace/简历模板_简约商务_可编辑.docx"
doc.save(out)
print("saved:", out)
