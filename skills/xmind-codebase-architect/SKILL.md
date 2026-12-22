---
name: xmind-codebase-architect
description: Reverse-engineer codebases, modules, request/data call chains, and refactoring impact analyses into interactive code-linked .xmind architecture mind maps (with vscode://file/... source-line jump badges, P1-P4 risk markers, boundaries, and cross-branch dependency arrows). Use when the user asks to map a codebase or repository architecture into Xmind, trace execution flows, evaluate refactoring blast radius, or onboard onto a project with a mind map.
---

# Codebase Architecture & Impact Mind Mapping (`xmind-codebase-architect`)

Turn real repository code—never guessed filenames—into interactive, source-linked `.xmind` architecture maps using `xmind_mcp`, rendered live in Antigravity's **Xmind Viewer** side pane.

## Workflow

1. **Survey the Codebase First**:
   - Inspect entrypoints, directory boundaries, core domain modules, external adapters, and key line numbers before generating the map.
   - Never fabricate file paths or line numbers; every linked file must exist in the workspace.

2. **Structure with Multi-Sheet or 4-Pillar Architecture Views & Professional Layouts**:
   - For full-repository onboarding or large subsystems, prefer `sheets_json` in `create_mind_map` (with `theme: "dark"` or `"business"`) and pick the best `structure_class` per sheet:
     1. **Topology & Module Boundaries (`系统拓扑与模块分层`, `structure_class: "org_down"` or `"balanced"`)**: Entrypoints / UI → Domain / Services → Storage / External Integrations.
     2. **Core Execution & Data Flows (`核心调用链与数据流`, `structure_class: "logic_right"`)**: End-to-end lifecycle of key requests, jobs, or state transitions.
     3. **Refactoring Hotspots & Blast Radius (`耦合风险与改造影响面`, `structure_class: "logic_right"`)**: Breaking interfaces, stateful bottlenecks, test coverage gaps (attach `callouts` speech bubbles on high-risk nodes!).
   - If you generate or locate an architecture diagram PNG/WebP, embed it directly onto the relevant module node via `"image_path": "/abs/workspace/docs/arch.png"`.
   - When refactoring directory paths across large architecture maps, use `update_mind_map` with `{"action": "search_and_replace", "fields": ["title", "href"], "find": "/old/dir/", "replace": "/new/dir/"}`, and audit architectural drift against Git `HEAD` via `diff_mind_maps` (`git_ref: "HEAD"`).

3. **Attach Clickable `</>` Source-Code Jump Links**:
   - On every concrete module, class, handler, or critical function topic, supply `code_file` (absolute path) and `code_line` (1-based integer), or `href: "vscode://file/<abs_path>:<line>"`.
   - Clicking the `</>` badge in **Xmind Viewer** jumps straight to that exact file and line in the IDE.

4. **Encode Architectural Semantics Visually**:
   - **Markers (`markers`)**:
     - `"priority-1"` (`P1`): Critical path, security boundary, or high-blast-radius interface
     - `"priority-2"` (`P2`): Stateful bottleneck or performance-sensitive path
     - `"flag-red"` (`⚑`): Tech debt, race-condition risk, or known defect hotspot
     - `"task-done"` / `"task-half"` / `"task-start"`: Migration or refactoring progress
   - **Cross-Branch Relationships (`relationships_json` or `add_relationship`)**:
     - Use dashed cross-branch arrows (`title`: `"calls"`, `"publishes event"`, `"reads state"`, `"invalidates cache"`) for horizontal cross-module dependencies rather than duplicating the same module under multiple tree branches.
   - **Boundaries & Summaries (`boundaries` / `summaries`)**:
     - Wrap cohesive child groups (e.g., `"Sandboxed Worker Zone"`, `"Public RPC Surface"`) with a boundary or summary bracket.
   - **Notes (`notes`)**:
     - Keep topic titles concise (`<= 45` chars); place invariants, payload contracts, complexity notes, or failure modes in `notes`.

5. **Verify Balance & Surface Side Pane Link**:
   - Call `analyze_mind_map` if the map exceeds ~40 nodes to check for overly dense branches (`> 9` direct children) and rebalance with `update_mind_map` (`move` / `reorder`) if needed.
   - Always include the one-click Side Pane viewer pill in your response (matching the user's language EN/中文):

     ```markdown
     [🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
     ```

## Example `create_mind_map` Payload Snippet

```json
{
  "title": "Payment Gateway Architecture",
  "output_path": "/abs/workspace/Payment_Gateway_Architecture.xmind",
  "topics_json": "[{\"title\":\"Ingress & Auth\",\"boundaries\":[{\"range\":\"(0,1)\",\"title\":\"Edge Layer\"}],\"children\":[{\"id\":\"node-webhook\",\"title\":\"Stripe Webhook Handler\",\"markers\":[\"priority-1\"],\"code_file\":\"/abs/workspace/src/api/webhook.ts\",\"code_line\":34,\"notes\":\"Verifies HMAC signature before enqueueing.\"},{\"id\":\"node-jwt\",\"title\":\"JWT Middleware\",\"code_file\":\"/abs/workspace/src/api/auth.ts\",\"code_line\":19}]},{\"title\":\"Settlement Engine\",\"children\":[{\"id\":\"node-ledger\",\"title\":\"Idempotent Ledger Writer\",\"markers\":[\"priority-1\",\"flag-red\"],\"code_file\":\"/abs/workspace/src/core/ledger.ts\",\"code_line\":112,\"notes\":\"Serializable tx retry on deadlock.\"}]}]",
  "relationships_json": "[{\"end1Id\":\"node-webhook\",\"end2Id\":\"node-ledger\",\"title\":\"enqueues settlement\"}]"
}
```
