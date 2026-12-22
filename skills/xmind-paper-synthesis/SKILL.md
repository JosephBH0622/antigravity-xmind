---
name: xmind-paper-synthesis
description: Synthesize academic papers, preprints, and multi-paper literature reviews into structured .xmind knowledge maps, or perform multimodal AI vision analysis on existing .xmind reading notes containing embedded figures, charts, and formula screenshots. Use when the user asks to summarize single or multiple research papers into Xmind, compare literature methodologies in a mind map, or read/analyze an .xmind file with embedded images.
---

# Academic Paper Synthesis & Multimodal Reading Notes (`xmind-paper-synthesis`)

Build rigorous scholarly `.xmind` synthesis maps from research papers, and seamlessly inspect user-curated `.xmind` reading notes containing pasted paper screenshots, architecture diagrams, and result tables.

## Mode A: Reading User `.xmind` Notes with Embedded Figures (Multimodal Vision)

Researchers frequently paste paper architecture figures, ablation tables, and theorem screenshots directly into `.xmind` nodes without typing text descriptions.

1. **Read Structure First**: Call `read_xmind_file` on the target `.xmind` path.
2. **Check Embedded Images (`stats.images_count`)**:
   - Whenever `stats.images_count > 0` (or any node has an `image` field), **immediately call `extract_xmind_images`** (`include_vision_blocks: true`).
   - `extract_xmind_images` maps every embedded `resources/*` image back to its exact `topic_path` / `topic_title` and returns native MCP multimodal `image` blocks so you visually read the figures, axes, equations, and tables directly in context.
3. **Preserve User Assets on Edit**: When enriching or reorganizing a user's `.xmind` reading notes, always use surgical `update_mind_map` operations (`add_child`, `set_notes`, `move`, `add_relationship`, `add_summary`) so embedded `resources/*` figures and Xmind desktop styling remain 100% intact.

## Mode B: Single-Paper Deep Breakdown (`.xmind`)

Structure single-paper `.xmind` notes for rapid scientific recall:

1. **Research Gap & Core Thesis (`研究痛点与核心假设`)**: Why prior approaches fail and the paper's key insight.
2. **Method & Architecture (`核心方法与架构机制`)**: Formal formulation, pipeline stages, training/inference objective.
3. **Experimental Design & Results (`实验设计与关键指标`)**: Datasets, strong baselines, quantitative gains (put exact numbers & table refs in `notes`), key ablations.
4. **Limitations, Failure Modes & Follow-up Ideas (`局限性与可拓展方向`)**: Unstated assumptions, compute bottlenecks, and actionable next experiments (mark high-value ideas with `"markers": ["star-orange"]` or `"priority-1"`).
- Attach DOI / arXiv / PDF links on key nodes via `href`.
- **Embed Key Paper Figures Directly INTO Nodes (`image_path` / `attach_image`)**: When high-resolution architecture plots or ablation tables have been extracted from a PDF (e.g., via `paper-processing`), pass `"image_path": "/abs/path/figure_1.png"` on the corresponding `.xmind` topic so both Xmind Desktop and the **Xmind Viewer** Side Pane display the figure inline!
- **PKM & Outliner Interoperability (`.canvas`, `.opml`, `.mm`)**: Use `convert_to_xmind` and `export_xmind` (`format: "canvas"`, `"opml"`, or `"mm"`) whenever the researcher wants to round-trip reading notes with **Obsidian Canvas**, **MarginNote**, **WorkFlowy**, **Logseq**, or **Freeplane**.

## Mode C: Multi-Paper Literature Synthesis Matrix (`.xmind`)

When synthesizing 3+ papers, **do NOT organize top-level branches merely as `Paper 1`, `Paper 2`, `Paper 3`**. Instead, synthesize by **Paradigm & Problem Dimension**:

1. **Sheet 1 — Taxonomy & Paradigm Synthesis (`技术流派与范式演进`)**:
   - Group approaches by methodological family.
   - Tag specific papers with `labels` (e.g., `["Vaswani+ 2017"]`, `["Dao+ 2023"]`) and `href` links.
   - Use **`summaries` (`概要`)** across sibling branches to state shared bottlenecks or trade-offs (e.g., `"Sub-quadratic memory, hardware-aware IO"`).
   - Use **`relationships` (`虚线关联线`)** to show intellectual lineage across branches (`"addresses bottleneck of"`, `"generalizes"`, `"empirically outperforms"`).
2. **Sheet 2 — Comparative Benchmark & Open Problems (`横向对比与开放问题`)**:
   - Evaluation benchmarks, assumption comparison, and unresolved research frontiers.

## Mandatory Side Pane Link

Always finish by presenting the one-click **Xmind Viewer** Side Pane pill (matching the user's language EN/中文):

```markdown
[🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
```
