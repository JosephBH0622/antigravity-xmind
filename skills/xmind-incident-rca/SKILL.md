---
name: xmind-incident-rca
description: Conduct production incident postmortems, 5-Whys / Ishikawa Fishbone root-cause analyses (RCA), bug debugging breakdowns, and chronological incident timeline maps in .xmind format with clickable vscode://file/... fault-line links, callout blast-radius badges, and exported remediation action checklists (tasks_md). Use when the user asks to analyze a bug, outage, stack trace, or postmortem into an Xmind fishbone or timeline mind map.
---

# Production Incident Postmortem & Fishbone Root-Cause Analysis (`xmind-incident-rca`)

Turn bug investigations, stack traces, and outage postmortems into crisp multi-sheet **Fishbone (`鱼骨图`) + Timeline (`时间轴`) + CAPA Remediation** `.xmind` mind maps using `xmind_mcp`, rendered live in Antigravity's **Xmind Viewer** side pane.

## 3-Sheet Postmortem & RCA Blueprint (`create_mind_map` with `sheets_json`)

1. **Sheet 1 — Fishbone Root-Cause Analysis (`鱼骨根因分析`, `structure_class: "fishbone"`)**:
   - **Root Topic (Fishbone Head)**: Concrete symptom / failure statement (e.g., `"Checkout Double-Charge Outage (2026-12)"`), annotated with a `callouts` bubble summarizing impact/blast radius (e.g., `[{"title": "Impact: 1.4% duplicate webhook retries over 18m"}]`).
   - **Level-1 Ribs (Causal Categories)**:
     - Software / Code defects: `Code & Logic`, `Concurrency & State`, `Config & Deployment`, `Upstream / DB & Cache`, `Observability & Guardrails` (or Chinese `代码逻辑`, `并发与状态`, `配置与发布`, `下游依赖与存储`, `监控与防线缺失`).
   - **Level-2+ Sub-Ribs (5-Whys Chain)**:
     - Drill down `Why 1 → Why 2 → Confirmed Root Cause`.
     - Stamp confirmed root cause(s) with `"markers": ["flag-red", "priority-1"]` and ruled-out hypotheses with `"markers": ["task-done"]` + `"labels": ["Ruled Out"]`.
     - Attach exact fault locations via `"code_file": "/abs/workspace/src/...", "code_line": <line>` so clicking `</>` jumps straight to the buggy line!

2. **Sheet 2 — Chronological Incident Timeline (`故障演进与止血时间轴`, `structure_class: "timeline"`)**:
   - Order Level-1 milestones chronologically left-to-right (`T-15m Bad Config Push` → `T+0m Alert Fired` → `T+6m Traffic Rollback` → `T+18m Full Recovery`).
   - If monitoring/error screenshots exist on disk, embed them directly onto the relevant milestone node via `"image_path": "/abs/path/error_spike.png"`.

3. **Sheet 3 — CAPA & Prevention Action Items (`防复发改进项`, `structure_class: "logic_right"`)**:
   - Group into `Immediate Hotfix (止血修复)`, `Hardening & Tests (架构加固与回归测试)`, and `Alerting & Runbook (监控与预案)`.
   - Tag every action item with `priority-1..3` + `task-start` (or `task-done`) markers and owner labels (`labels: ["@payments"]`).
   - Optionally call `export_xmind` with `format: "tasks_md"` to generate a ready-to-track Markdown remediation checklist!

## Mandatory Side Pane Link

Always finish by presenting the one-click **Xmind Viewer** Side Pane pill (matching the user's language EN/中文):

```markdown
[🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
```
