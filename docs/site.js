// The site, shell options and preview switch work without JavaScript.
const status = document.querySelector('.os + [role="status"]');
const original = status.textContent;
const chinese = document.documentElement.lang === 'zh-CN';
const commands = document.querySelector('.os');
let clearStatus;

commands.addEventListener('change', () => { status.textContent = original; });
if (window.isSecureContext && navigator.clipboard?.writeText) {
  for (const button of commands.querySelectorAll('button')) {
    button.hidden = false;
    button.addEventListener('click', async () => {
      const command = button.previousElementSibling;
      clearTimeout(clearStatus);
      try {
        await navigator.clipboard.writeText(command.textContent);
        status.textContent = chinese ? '命令已复制。' : 'Command copied.';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(command);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = chinese ? '命令已选中，请手动复制。' : 'Command selected. Copy it manually.';
      }
      clearStatus = setTimeout(() => { status.textContent = original; }, 4000);
    });
  }
}
