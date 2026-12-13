import { h } from '../dom.js';
import { toast } from '../toast.js';
import { stamp } from '../format.js';
import { GAME_VERSION } from '../../config.js';
import { loadPrefs, setCrt } from '../prefs.js';

export default {
  id: 'sys',
  label: 'SYS',
  icon: '⚙',
  render(container, ctx) {
    const { saves, store } = ctx;
    const importText = h('textarea', { class: 'input', rows: '4', placeholder: 'Paste save JSON here', 'aria-label': 'Paste save JSON', spellcheck: 'false' });
    const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', tabindex: '-1' });
    const errBox = h('p', { class: 'error', role: 'alert', hidden: true });
    const showError = (m) => { errBox.textContent = m; errBox.hidden = !m; };

    const doExport = () => {
      const text = saves.exportString(store.get());
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = h('a', { href: url, download: `t2m-save-${stamp()}.json` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Save exported');
    };
    const doCopy = async () => {
      const text = saves.exportString(store.get());
      try {
        await navigator.clipboard.writeText(text);
        toast('Save copied to clipboard');
      } catch {
        importText.value = text; importText.focus(); importText.select();
        toast('Clipboard unavailable. Text placed in the box below to copy manually.', 'warn', 5000);
      }
    };
    const applyImport = (text) => {
      showError('');
      let state;
      try { state = saves.importString(text); } catch (e) { showError(e.message); return; }
      if (!confirm('Replace your current save with the imported one? A backup of the current save is kept.')) return;
      saves.commitImport(state);
      store.replace(state);
      importText.value = '';
      toast('Save imported');
    };
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files[0];
      fileInput.value = '';
      if (!f) return;
      try { applyImport(await f.text()); } catch { showError('Could not read that file.'); }
    });

    let armed = false, timer;
    const resetBtn = h('button', { class: 'btn btn--danger', type: 'button' }, 'Reset save');
    resetBtn.addEventListener('click', () => {
      if (!armed) {
        armed = true; resetBtn.textContent = 'Tap again to confirm RESET';
        timer = setTimeout(() => { armed = false; resetBtn.textContent = 'Reset save'; }, 4000);
        return;
      }
      clearTimeout(timer); armed = false; resetBtn.textContent = 'Reset save';
      ctx.resetGame();
      toast('Save reset', 'warn');
    });

    const updBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const reg = ctx.swReg && (await ctx.swReg());
      if (!reg) { toast('No service worker active'); return; }
      try { await reg.update(); toast('Checked for update'); } catch { toast('Update check failed', 'warn'); }
    } }, 'Check for update');

    const crtBtn = h('button', { class: 'btn', type: 'button', id: 'crt-toggle', 'aria-pressed': 'true' });
    const syncCrt = () => { const on = loadPrefs().crt; crtBtn.textContent = on ? 'ON' : 'OFF'; crtBtn.setAttribute('aria-pressed', String(on)); crtBtn.classList.toggle('btn--primary', on); };
    crtBtn.addEventListener('click', () => { setCrt(!loadPrefs().crt); syncCrt(); });
    syncCrt();

    container.append(
      h('div', { class: 'page-title' }, h('span', {}, 'SYSTEM'), h('a', { href: '#/stat', id: 'sys-back' }, '◂ BACK')),
      h('section', { class: 'panel' },
        h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, 'Display')),
        h('div', { class: 'toggle' }, h('span', {}, 'CRT effects (scanlines, vignette, glow)'), crtBtn),
        h('p', { class: 'hint' }, 'Interface preference, stored on this device only. Handshake flicker also stops under reduced-motion.')),
      h('section', { class: 'panel' },
        h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, 'Save data')),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn--primary', type: 'button', onclick: doExport }, 'Export save'),
          h('button', { class: 'btn', type: 'button', onclick: doCopy }, 'Copy to clipboard')),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, 'Import from file'), fileInput),
        importText,
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => applyImport(importText.value) }, 'Import pasted text')),
        errBox),
      h('section', { class: 'panel' },
        h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, 'Danger zone')),
        h('div', { class: 'row' }, resetBtn)),
      h('section', { class: 'panel' },
        h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, 'About')),
        h('p', {}, `Terminal 2 Mobil v${GAME_VERSION}`),
        h('div', { class: 'row' }, updBtn)));
  },
};
