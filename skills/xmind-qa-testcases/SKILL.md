---
name: xmind-qa-testcases
description: Generate deep MECE QA test-case mind maps (.xmind) from PRDs, user stories, API specs, or code changes with P0-P3 priority markers, preconditions, steps, and expected results, and export standardized Excel (.xlsx) test suites compatible with Jira, TestRail, ZenTao (禅道), and PingCode. Use when the user asks to design test cases in Xmind, audit QA coverage, or export Xmind test cases to Excel.
---

# QA Test-Case Design & Excel Suite Workflow (`xmind-qa-testcases`)

Design rigorous, production-grade QA test-case mind maps in `.xmind` format and export them losslessly to standardized `.xlsx` test suites via `export_xmind(format: "testcase_xlsx")`.

## 1. Six-Dimension MECE Coverage Matrix

Avoid shallow happy-path-only outlines. Decompose every feature, endpoint, or PRD across all applicable test dimensions:

1. **Core Happy Path (`正向核心主流程`)**: Smoke & end-to-end business value path.
2. **Equivalence & Boundary Values (`等价类与边界值`)**: Empty/null, `min-1` / `min` / `max` / `max+1`, precision/rounding, Unicode/Emoji, injection/XSS payloads.
3. **State Machine, Idempotency & Concurrency (`状态流转、幂等与并发`)**: Illegal state jumps, duplicate submission, replay/retry, concurrent write conflict, cancellation/rollback.
4. **Auth, Permissions & Isolation (`鉴权、RBAC 越权与多租户隔离`)**: Unauthenticated, expired token, horizontal IDOR, vertical privilege escalation.
5. **Fault Tolerance & Degradation (`异常依赖、弱网与容错降级`)**: Upstream timeout, 5xx/rate-limit, partial batch failure, offline/retry UX.
6. **Compatibility, Performance & Audit (`兼容性、性能水位与埋点审计`)**: Pagination limits, audit trail integrity, cross-platform/i18n rendering.

## 2. Canonical Node Hierarchy for Lossless `testcase_xlsx` Export

Structure each sheet cleanly so both human reviewers on the Xmind canvas and the `testcase_xlsx` exporter extract structured columns (`ID`, `Module`, `Scenario`, `Test Case Title`, `Priority`, `Preconditions`, `Steps`, `Expected Result`, `Notes`) with 100% fidelity:

- **Root Topic**: `<Feature / PRD / Release Name>`
- **Level 1 (`Module / 功能模块`)**: Subsystem or functional module (e.g., `Checkout & Coupon`, `结算与优惠券`)
- **Level 2 (`Scenario / 测试场景`)**: Coverage dimension or sub-scenario (e.g., `Concurrency & Idempotency`, `并发与幂等防重`)
- **Level 3 (`Test Case / 测试用例标题`)**: Concrete, verifiable test case title with **Priority Marker**:
  - `"markers": ["priority-1"]` → exported as **`P0`** (Blocker / Smoke)
  - `"markers": ["priority-2"]` → exported as **`P1`** (Core Functional)
  - `"markers": ["priority-3"]` → exported as **`P2`** (Boundary / Negative)
  - `"markers": ["priority-4"]` → exported as **`P3`** (Low / Exploratory)
- **Level 4 (Leaf Metadata Nodes under each Test Case)**:
  - English prefix convention:
    - `Precondition: <setup state>`
    - `Step: 1. <action A>; 2. <action B>`
    - `Expected: <observable outcome & DB/API assertion>`
  - Chinese prefix convention (`中文前缀约定`):
    - `前置条件：<账号/数据准备状态>`
    - `操作步骤：1. <动作一>；2. <动作二>`
    - `预期结果：<界面提示 + 接口状态码 + 落库/幂等校验>`

## 3. Execution, PRD Diffing & Multi-Platform Export Checklist

1. **Author with Clean Right-Logic Layout**: Pass `structure_class: "logic_right"` and `theme: "business"` to `create_mind_map` (the standard QA review layout), or expand incrementally per module with `update_mind_map` for large 50+ case PRDs. Attach failure/UI screenshots onto test-case nodes via `image_path` / `attach_image` when doing regression reviews.
2. **PRD / Test-Suite Version Diffing (`diff_mind_maps`)**: When a PM provides `PRD_v1.xmind` and `PRD_v2.xmind`, call `diff_mind_maps` (with `output_diff_path` to generate a visual `[+新增]/[~修改]/[-已删]/[⇄迁移]` review map) so zero modified requirements escape QA coverage!
3. **Reverse Import Existing Platform Sheets (`convert_to_xmind`)**: Users can convert legacy ZenTao / MeterSphere / TAPD / Jira `.xlsx` or `.csv` test exports directly back into `.xmind` via `convert_to_xmind` — slash module paths (`/A/B/C`), `P0–P3` / `1–4` priority markers, and precondition/step/expected children are automatically reconstructed!
4. **Export Exact Target Platform Format (`export_xmind`)**:
   - Generic Jira / PingCode / TestRail Excel: `format: "testcase_xlsx"`
   - **ZenTao (`禅道`) CSV** (UTF-8 BOM, numeric `1–4` priority, `/模块/子模块`, numbered step alignment): `format: "zentao_csv"`
   - **MeterSphere v2/v3 Excel** (`步骤描述` / `编辑模式: STEP` / full `/A/B/C` path): `format: "metersphere_xlsx"`
   - **Tencent TAPD Excel** (`用例目录` / `用例等级` / `用例步骤`): `format: "tapd_xlsx"`
   - **TestLink XML** (nested `<testsuite>` + `<steps>`): `format: "testlink_xml"`
5. Always surface the interactive Side Pane pill in your reply (users can also click **`XLSX ▾`** in the Side Pane toolbar to export Generic, MeterSphere, or TAPD `.xlsx` in one click):

   ```markdown
   [🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
   ```
