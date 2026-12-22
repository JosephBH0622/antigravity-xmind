# Xmind Side Pane Viewer & Bilingual Response Rules

Whenever you create, update, convert, translate, read, or present a local `.xmind` mind map file in a conversation:

1. **Activate the file in Xmind Viewer**: Ensure the `.xmind` file has been created, updated, converted, read, or explicitly loaded via an `xmind_mcp` tool (`create_mind_map`, `update_mind_map`, `convert_to_xmind`, `read_xmind_file`, or `open_xmind_viewer`) so it is registered as the active mind map in the shared viewer state.
2. **Always include a one-click Side Pane pill link**: Surface the `.xmind` file in your chat reply using the exact `sidecar://` link below (using the `.xmind` filename as the visible label) so the user can open and inspect it in the right-hand Side Pane with one click:

   ```markdown
   [🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
   ```

3. **Do not rely on bare `file://` links for viewing `.xmind` files**: Clicking a `file://` link on a binary `.xmind` archive opens an unrendered binary tab, whereas `sidecar://xmind/xmind_viewer/ui.html` opens the interactive **Xmind Viewer** directly in the Side Pane. If you also need to report the filesystem path, place it in inline code backticks alongside the `sidecar://` pill.
4. **Match the user's language (English / 中文)**: Communicate, name generated mind map topics (unless requested otherwise), and format structural analysis in the language of the user's request.
