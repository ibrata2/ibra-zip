'use strict';
// نافذة المهام السريعة (من الزر اليمين)
(async () => {
  await initCore();
  const fit = () => { const b = $('.modal .box'); if (b) api.height(b.scrollHeight + 42); }; new MutationObserver(() => requestAnimationFrame(fit)).observe(document.body, { childList: true });
  const task = await api.task(new URLSearchParams(location.search).get('id')); if (!task) return api.close();
  const { action, paths } = task;
  if (action === 'zip' || action === '7z') {
    const x = '.' + action, sg = await api.suggest(paths, x); const m = await api.measure(paths); const total = m.ok ? m.value.size : 0;
    const r = await job('create', { out: await api.join(sg.dir, sg.name + x), sources: paths, opts: { format: action, level: S.info.settings.level }, unique: true }, { title: sg.name + x, total });
    if (!r.ok) await showError(r, sg.name + x);
  } else {
    const seen = new Set(); let last = null;
    for (const p of paths) {
      const i = await openArchive(p, { silent: paths.length > 1 }); if (!i || seen.has(i.file)) continue; seen.add(i.file);
      if (action === 'test') { if (!(await ensureUnlocked(i))) continue; const r = await job('test', { file: i.file }, { title: i.name, total: i.total }); if (!r.ok) await showError(r, i.name); else await dialog({ title: `${icon('check', 'good')} ${t('done')}`, body: `<p class="mono">${esc(i.name)}</p><p>${t('okTest')}</p>`, buttons: [{ label: t('ok'), primary: true, value: 1 }] }); continue; }
      const dir = (await api.pathInfo(i.file)).dir; const d = await doExtract(i, { dest: dir, mode: action === 'to' ? 'sub' : 'here', quietDone: true }); if (d) last = d;
    }
    if (last && action === 'to' && S.info.settings.openAfter) await api.show(last);
  }
  api.close();
})();
