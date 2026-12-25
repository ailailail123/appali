/**
 * المنسّق الرئيسي للموقع (State Machine + UI Events + Iterative Sculpting Loop).
 */
import { CATEGORY_LABELS, escapeHtml, STORAGE_KEYS } from './config.js';
import { executeSculptOperationsStepByStep } from './sculptTools.js';
import { loadSettings, saveSettings, hasGeminiKey } from './settings.js';
import { SkillsManager } from './skillsManager.js';
import { SculptViewer3D } from './viewer3d.js';
import { auditScene } from './auditScene.js';
import { PRESET_MODELS } from './presets.js';
import { parseManualJson } from './manualJson.js';
import {
  resizeImageToBase64,
  listAvailableModels,
  testGeminiConnection,
  analyzeReferenceImage,
  runSculptRound
} from './geminiService.js';
import { submitExternalImageTo3D } from './meshService.js';

const state = {
  settings: loadSettings(),
  skillsManager: new SkillsManager(),
  viewer: null,
  referenceImage: null,
  analysis: null,
  rounds: [],
  activeRoundIndex: -1,
  currentAudit: null,
  busy: false,
  abortController: null,
  manualUndoSnapshot: null,
  wireframe: false,
  gridVisible: true,
  autoRotate: false
};

const $ = (id) => document.getElementById(id);

function setStatus(text, tone = 'ready') {
  const pill = $('statusPill');
  const txt = $('statusText');
  if (txt) txt.textContent = text;
  if (pill) pill.dataset.tone = tone;
}

function setProgress(percent, label = '') {
  const wrap = $('progressWrap');
  const bar = $('progressBar');
  const lbl = $('progressLabel');
  if (!wrap || !bar) return;
  if (percent === null) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  bar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  if (lbl) lbl.textContent = label;
}

function toast(message, type = 'info') {
  const container = $('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 300);
  }, 3600);
}

function setBusy(isBusy) {
  state.busy = isBusy;
  const controls = [
    'btnAnalyze', 'btnSculptLoop', 'btnRefineOnce', 'btnExternal3D',
    'btnExportGlb', 'btnExecuteManual', 'btnClearScene', 'glbImport', 'jsonImport'
  ];
  controls.forEach((id) => {
    const el = $(id);
    if (el) el.disabled = isBusy;
  });
  const stopBtn = $('btnStop');
  if (stopBtn) stopBtn.hidden = !isBusy;
  const undoBtn = $('btnUndoManual');
  if (undoBtn) undoBtn.disabled = isBusy || !state.manualUndoSnapshot;
  document.querySelectorAll('[data-preset]').forEach((button) => { button.disabled = isBusy; });
}

function showMobileViewport() {
  if (!window.matchMedia('(max-width: 780px)').matches) return;
  document.body.dataset.mobileView = 'viewport';
  document.querySelectorAll('[data-mobile-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.mobileView === 'viewport');
  });
  requestAnimationFrame(() => state.viewer?.handleResize());
}

function parseManualOperations() {
  const parsed = parseManualJson($('manualJsonInput').value);
  const operations = Array.isArray(parsed) ? parsed : parsed?.operations;
  if (!Array.isArray(operations)) {
    throw new Error('يجب أن يكون JSON مصفوفة عمليات أو كائناً يحتوي على مصفوفة "operations".');
  }
  if (!operations.length) throw new Error('قائمة العمليات فارغة؛ أضف عملية نحت واحدة على الأقل.');
  if (operations.length > 120) throw new Error('الحد الأقصى 120 عملية في كل تنفيذ.');
  const invalidIndex = operations.findIndex((operation) =>
    !operation || typeof operation !== 'object' || Array.isArray(operation)
    || typeof operation.op !== 'string' || !operation.op.trim()
  );
  if (invalidIndex !== -1) {
    throw new Error(`العملية رقم ${invalidIndex + 1} غير صالحة: كل عنصر يجب أن يكون كائناً ويحتوي على حقل نصي "op".`);
  }
  return operations;
}

async function executeManualJson() {
  if (state.busy || !state.viewer) return;
  let operations;
  try {
    operations = parseManualOperations();
  } catch (error) {
    $('manualAuditReport').textContent = error.message;
    setStatus('أوامر JSON غير صالحة', 'err');
    toast(error.message, 'err');
    return;
  }

  showMobileViewport();
  discardManualUndo();
  state.manualUndoSnapshot = {
    scene: state.viewer.snapshotSceneState(),
    rounds: state.rounds.slice(),
    activeRoundIndex: state.activeRoundIndex,
    analysis: state.analysis
  };
  $('btnUndoManual').disabled = false;
  const buildMode = $('manualBuildMode').value;
  if (buildMode === 'replace') {
    state.viewer.clearProcedural();
    state.viewer.clearImported();
    state.rounds = [];
    state.activeRoundIndex = -1;
  }

  const stepDelays = { fast: 0, medium: 45, detailed: 160 };
  const progressive = $('manualProgressiveBuild').checked;
  state.abortController = new AbortController();
  setBusy(true);
  setStatus('بدء النحت اليدوي...', 'busy');
  let rollbackFailedBuild = false;
  try {
    let result;
    if (progressive) {
      result = await executeSculptOperationsStepByStep(state.viewer.modelRoot, operations, {
        shadingMode: state.viewer.shadingMode,
        showOutlines: state.viewer.showOutlines,
        signal: state.abortController.signal,
        stepDelayMs: stepDelays[$('manualBuildSpeed').value] ?? stepDelays.medium,
        onStep: ({ index, total, operation }) => {
          const partName = operation.id || operation.targetId || operation.sourceId || operation.op;
          setStatus(`نحت: ${partName}`, 'busy');
          setProgress((index / total) * 100, `الخطوة ${index}/${total} — ${partName} (${operation.op})`);
          if (index === 1 || index % 5 === 0 || index === total) {
            state.viewer.frameModel();
            refreshAuditUI();
          }
        }
      });
    } else {
      setProgress(85, `تنفيذ ${operations.length} عملية نحت مباشرة...`);
      result = state.viewer.applyOperations(operations);
    }
    state.viewer.frameModel();
    const captures = state.viewer.captureMultiAngles();
    renderFilmstrip(captures);
    refreshAuditUI();
    if ((!result.applied.length && !result.errors.length)
      || (!state.currentAudit.partCount && result.errors.length)) {
      rollbackFailedBuild = true;
      const details = result.errors.length ? `\n${result.errors.join('\n')}` : '';
      throw new Error(`لم يُنشأ أي جزء ظاهر. تحقق من أنواع الأوامر ومعرّفات الأجزاء.${details}`);
    }
    if (result.applied.length) {
      state.rounds.push({
        round: state.rounds.length + 1,
        critique: `تنفيذ يدوي لـ ${result.applied.length} عملية نحت.`,
        operations,
        score: state.currentAudit?.score ?? 0,
        changedParts: result.applied.map((item) => item.id).filter(Boolean),
        report: state.currentAudit,
        captures,
        timestamp: Date.now()
      });
      state.activeRoundIndex = state.rounds.length - 1;
      renderRoundsHistory();
    }
    setStatus(`اكتمل النحت (${result.applied.length} عملية)`, result.errors.length ? 'err' : 'ok');
    setProgress(100, `تم تنفيذ ${result.applied.length} عملية${result.errors.length ? ` مع ${result.errors.length} ملاحظة` : ''}.`);
    if (result.errors.length) {
      $('manualAuditReport').textContent = `اكتمل التنفيذ مع ملاحظات:\n${result.errors.join('\n')}`;
      toast(`اكتمل النحت مع ${result.errors.length} ملاحظة؛ راجع التقرير.`, 'warn');
    } else {
      toast(`تم تنفيذ ${result.applied.length} عملية نحت بنجاح.`, 'ok');
    }
  } catch (error) {
    if (error.name === 'AbortError') {
      setStatus('تم إيقاف التنفيذ', 'ready');
      toast('تم إيقاف النحت. استخدم التراجع لاستعادة الحالة السابقة.', 'info');
    } else {
      console.error('تعذر تنفيذ أوامر النحت اليدوي:', error);
      if (rollbackFailedBuild && state.manualUndoSnapshot) {
        restoreManualSnapshot();
      }
      setStatus('تعذر تنفيذ الأوامر', 'err');
      $('manualAuditReport').textContent = `تعذر بناء المجسم:\n${error.message}`;
      toast(error.message, 'err');
    }
  } finally {
    setBusy(false);
    setTimeout(() => setProgress(null), 1200);
  }
}

function restoreManualSnapshot() {
  if (!state.manualUndoSnapshot || !state.viewer) return;
  state.viewer.restoreSceneState(state.manualUndoSnapshot.scene);
  state.viewer.disposeSceneSnapshot(state.manualUndoSnapshot.scene);
  state.rounds = state.manualUndoSnapshot.rounds;
  state.activeRoundIndex = state.manualUndoSnapshot.activeRoundIndex;
  state.analysis = state.manualUndoSnapshot.analysis;
  state.manualUndoSnapshot = null;
  $('btnUndoManual').disabled = true;
  state.viewer.frameModel();
  refreshAuditUI();
  renderFilmstrip(state.viewer.captureMultiAngles());
  renderRoundsHistory();
}

function undoManualExecution() {
  if (!state.manualUndoSnapshot || !state.viewer || state.busy) return;
  restoreManualSnapshot();
  $('manualAuditReport').textContent = 'تمت استعادة الحالة السابقة. أعد تشغيل الفحص لتحديث التقرير.';
  setStatus('تم التراجع عن آخر تنفيذ', 'ok');
  toast('تمت استعادة حالة المجسم السابقة.', 'ok');
}

function discardManualUndo() {
  if (state.manualUndoSnapshot && state.viewer) {
    state.viewer.disposeSceneSnapshot(state.manualUndoSnapshot.scene);
  }
  state.manualUndoSnapshot = null;
  if ($('btnUndoManual')) $('btnUndoManual').disabled = true;
}

async function shareOrDownloadViews() {
  if (!state.viewer) return;
  try {
    const captures = state.viewer.captureMultiAngles();
    const contactSheet = captures.contactSheet;
    if (!contactSheet?.dataUrl) throw new Error('تعذر إنشاء صورة الزوايا الأربع.');
    renderFilmstrip(captures);
    const download = () => {
      const link = document.createElement('a');
      link.href = contactSheet.dataUrl;
      link.download = 'sculpt-views-2x2.jpg';
      link.click();
    };
    if (navigator.share && navigator.canShare) {
      try {
        const blob = await (await fetch(contactSheet.dataUrl)).blob();
        const file = new File([blob], 'sculpt-views-2x2.jpg', { type: 'image/jpeg' });
        if (!navigator.canShare({ files: [file] })) {
          download();
          toast('تم تنزيل لقطة الزوايا الأربع بدقة 1024×1024.', 'ok');
          return;
        }
        await navigator.share({ title: 'لقطات زوايا المجسم', files: [file] });
        toast('تمت مشاركة لقطة الزوايا الأربع.', 'ok');
      } catch (error) {
        if (error.name === 'AbortError') return;
        download();
        toast('تعذرت المشاركة؛ تم تنزيل لقطة الزوايا الأربع.', 'warn');
      }
    } else {
      download();
      toast('تم تنزيل لقطة الزوايا الأربع بدقة 1024×1024.', 'ok');
    }
  } catch (error) {
    if (error.name === 'AbortError') return;
    toast(`تعذر حفظ أو مشاركة اللقطة: ${error.message}`, 'err');
  }
}

async function auditAndCopyReport() {
  const report = auditScene(state.viewer?.getAuditRoot());
  const issueLabels = {
    PART_OVERLAP: 'تداخل أجزاء',
    FLOATING_PARTS: 'أجزاء طائرة',
    MISSING_MIRROR: 'تناظر مكسور',
    ASYMMETRIC_PAIR: 'تناظر مكسور',
    LOW_DETAIL: 'قلة تفاصيل'
  };
  const highlights = [...new Set(report.issues.map((issue) => issueLabels[issue.code]).filter(Boolean))];
  const ids = report.parts.map((part) => part.id);
  const text = [
    `تقرير فحص المجسم — النتيجة: ${report.score}/100`,
    `عدد الأجزاء: ${report.partCount} | عدد المثلثات: ${report.triangleCount}`,
    `أبرز المشاكل: ${highlights.length ? highlights.join('، ') : 'لا توجد مشاكل من الفئات المطلوبة.'}`,
    '',
    'الأجزاء (IDs):',
    ids.length ? ids.join(', ') : '(لا توجد أجزاء)',
    '',
    'التفاصيل:',
    report.summaryText
  ].join('\n');
  $('manualAuditReport').textContent = text;
  try {
    await navigator.clipboard.writeText(text);
    toast('تم فحص المجسم ونسخ التقرير إلى الحافظة.', 'ok');
  } catch (_error) {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents($('manualAuditReport'));
    selection.removeAllRanges();
    selection.addRange(range);
    toast('ظهر التقرير. تعذر النسخ المباشر؛ حدّد النص وانسخه يدوياً.', 'warn');
  }
}

function refreshAuditUI() {
  if (!state.viewer) return;
  const report = auditScene(state.viewer.getAuditRoot());
  state.currentAudit = report;
  $('metricScore').textContent = `${report.score}/100`;
  $('metricScore').dataset.level = report.score >= 80 ? 'good' : report.score >= 55 ? 'mid' : 'low';
  $('metricParts').textContent = String(report.partCount);
  $('metricTris').textContent = report.triangleCount.toLocaleString('en-US');

  const issuesEl = $('auditIssues');
  if (report.issues.length === 0) {
    issuesEl.innerHTML = '<div class="empty-inline ok">لا توجد عيوب هندسية مرصودة. المجسم متماسك وملامس للأرض!</div>';
  } else {
    issuesEl.innerHTML = report.issues.map((iss) => `<div class="issue-item sev-${escapeHtml(iss.severity)}">
          <span class="sev-dot"></span>
          <span>${escapeHtml(iss.message)}</span>
        </div>`).join('');
  }

  const partsEl = $('partsList');
  if (report.parts.length === 0) {
    partsEl.innerHTML = '<div class="empty-inline">المشهد فارغ. جرّب أحد النماذج الجاهزة أو ابدأ النحت.</div>';
  } else {
    partsEl.innerHTML = report.parts.map((p) => `<div class="part-row">
          <span class="color-dot" style="background:${escapeHtml(p.color)}"></span>
          <span class="part-name">${escapeHtml(p.id)}</span>
          <span class="part-meta">${escapeHtml(p.op)}</span>
        </div>`).join('');
  }
}

function renderFilmstrip(captures = []) {
  const strip = $('angleFilmstrip');
  if (!strip) return;
  if (!captures.length) {
    strip.innerHTML = '<div class="filmstrip-empty">تظهر هنا لقطات الزوايا الأربع للمجسم الحالي.</div>';
    return;
  }
  strip.innerHTML = captures.map((c) => `<figure class="shot-card">
        <img src="${c.dataUrl}" alt="${escapeHtml(c.label)}" loading="lazy" />
        <figcaption>${escapeHtml(c.label)}</figcaption>
      </figure>`).join('');
}

function hasValidFourViewCheck(check) {
  const score = Number(check?.matchScore);
  return Number.isFinite(score)
    && score >= 90
    && score <= 100
    && [check.frontMatch, check.threeQuarterMatch, check.sideMatch, check.backMatch]
      .every((note) => typeof note === 'string' && note.trim())
    && Array.isArray(check.missingDetailsFixed);
}

function renderRoundsHistory() {
  const el = $('roundsList');
  if (!el) return;
  if (state.rounds.length === 0) {
    el.innerHTML = '<div class="empty-inline">لا توجد جولات مسجّلة بعد.</div>';
    return;
  }
  const qualityTrail = state.rounds.map((round) => round.score).join(' ← ');
  el.innerHTML = `<div class="empty-inline">تطور الجودة: ${escapeHtml(qualityTrail)}/100</div>` + state.rounds.map((r, idx) => {
    const active = idx === state.activeRoundIndex ? 'active' : '';
    const changedParts = (r.changedParts || []).slice(0, 8).join('، ');
    const fourViewCheck = r.fourViewCheck;
    const angleChecks = fourViewCheck ? [
      ['أمام', fourViewCheck.frontMatch],
      ['3/4', fourViewCheck.threeQuarterMatch],
      ['جانب', fourViewCheck.sideMatch],
      ['خلف', fourViewCheck.backMatch]
    ].map(([label, note]) => `<div><strong>${label}:</strong> ${escapeHtml(note || 'لا توجد ملاحظة.')}</div>`).join('') : '';
    const fixedDetails = fourViewCheck?.missingDetailsFixed;
    return `<div class="round-card ${active}">
        <div class="round-head">
          <strong>جولة ${r.round}</strong>
          <span class="score-chip">${r.beforeScore !== undefined ? `${r.beforeScore} ← ` : ''}${r.score}/100</span>
        </div>
        ${r.reasoning ? `<div class="round-reasoning"><strong>تفكير النحّات</strong><p>${escapeHtml(r.reasoning)}</p></div>` : ''}
        <p>${escapeHtml(r.critique || '')}</p>
        ${fourViewCheck ? `<div class="round-reasoning four-view-report">
          <strong>تقرير مطابقة الزوايا الأربع — ${Number(fourViewCheck.matchScore) || 0}%</strong>
          ${angleChecks}
          <div><strong>تفاصيل أُصلحت:</strong> ${escapeHtml(Array.isArray(fixedDetails) && fixedDetails.length ? fixedDetails.join('، ') : 'لا توجد تفاصيل مسجلة.')}</div>
        </div>` : ''}
        ${changedParts ? `<small class="helper-text">الأجزاء المعدّلة/المضافة: ${escapeHtml(changedParts)}</small>` : ''}
        <button class="btn btn-sm btn-ghost" data-restore-round="${idx}">استعادة هذه الجولة</button>
      </div>`;
  }).join('');

  el.querySelectorAll('[data-restore-round]').forEach((btn) => {
    btn.addEventListener('click', () => restoreRound(Number(btn.dataset.restoreRound)));
  });
}

function restoreRound(idx) {
  const target = state.rounds[idx];
  if (!target || !state.viewer) return;
  discardManualUndo();
  state.viewer.clearProcedural();
  const cumulative = [];
  for (let i = 0; i <= idx; i++) cumulative.push(...(state.rounds[i].operations || []));
  state.viewer.applyOperations(cumulative);
  state.viewer.frameModel();
  state.activeRoundIndex = idx;
  if (target.captures?.length) renderFilmstrip(target.captures);
  refreshAuditUI();
  renderRoundsHistory();
  toast(`تمت استعادة الجولة ${target.round} بنجاح.`, 'ok');
}

function renderSkillsList() {
  const list = $('skillsList');
  if (!list) return;
  const skills = state.skillsManager.getAllSkills();
  list.innerHTML = skills.map((s) => `<div class="skill-card">
        <div class="skill-top">
          <label class="switch-row">
            <input type="checkbox" data-toggle-skill="${escapeHtml(s.id)}" ${s.enabled ? 'checked' : ''} />
            <span class="skill-name">${escapeHtml(s.name)}</span>
          </label>
          <span class="badge ${s.source === 'custom' ? 'badge-custom' : ''}">${s.source === 'custom' ? 'مخصّص' : 'مدمج'}</span>
        </div>
        <div class="skill-meta">
          <span>${escapeHtml(s.id)}.md</span>
          ${s.source === 'custom' ? `<button class="link-danger" data-del-skill="${escapeHtml(s.id)}">حذف</button>` : ''}
        </div>
      </div>`).join('');

  list.querySelectorAll('[data-toggle-skill]').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      state.skillsManager.toggleSkill(e.target.dataset.toggleSkill, e.target.checked);
    });
  });
  list.querySelectorAll('[data-del-skill]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      state.skillsManager.deleteCustomSkill(e.target.dataset.delSkill);
      renderSkillsList();
      toast('تم حذف المهارة المخصصة.', 'info');
    });
  });
}

function renderAnalysisCard() {
  const box = $('analysisResult');
  if (!box) return;
  const a = state.analysis;
  if (!a) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const paletteHtml = (a.palette || []).map((c) => `<span class="swatch" title="${escapeHtml(c.name)} ${escapeHtml(c.hex)}">
        <i style="background:${escapeHtml(c.hex)}"></i>${escapeHtml(c.hex)}
      </span>`).join('');
  const warnsHtml = (a.warnings || []).length
    ? `<ul class="warn-list">${a.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`
    : '<div class="empty-inline ok">الصورة واضحة ومناسبة جداً للنحت!</div>';
  const visibleDetailsHtml = (a.visibleDetails || []).length
    ? `<ul>${a.visibleDetails.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : '<div class="empty-inline">لم تُسجّل تفاصيل مرصودة.</div>';
  const inferredMissingPartsHtml = (a.inferredMissingParts || []).length
    ? `<ul>${a.inferredMissingParts.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : '<div class="empty-inline">لم تُسجّل أجزاء مخفية أو غير واضحة.</div>';

  box.innerHTML = `
    <div class="analysis-head">
      <strong>${escapeHtml(a.title)}</strong>
      <span class="badge">${escapeHtml(CATEGORY_LABELS[a.category] || a.category)}</span>
    </div>
    <p class="analysis-summary">${escapeHtml(a.planSummary)}</p>
    <div class="palette-row">${paletteHtml}</div>
    <div class="analysis-details">
      <h3>التفاصيل المرصودة في الصورة</h3>
      ${visibleDetailsHtml}
    </div>
    <div class="analysis-details">
      <h3>أجزاء مخفية سيُكملها AI تلقائياً</h3>
      ${inferredMissingPartsHtml}
    </div>
    ${warnsHtml}
    <details class="prompt-details">
      <summary>وصف جاهز لمحركات Image-to-3D (إنجليزي)</summary>
      <textarea readonly rows="3">${escapeHtml(a.imageTo3DPrompt || '')}</textarea>
    </details>
  `;
}

function loadPreset(presetKey) {
  const preset = PRESET_MODELS[presetKey];
  if (!preset || !state.viewer) return;
  showMobileViewport();
  discardManualUndo();
  state.viewer.clearImported();
  state.viewer.clearProcedural();
  const res = state.viewer.applyOperations(preset.operations);
  state.viewer.frameModel();
  const captures = state.viewer.captureMultiAngles();
  renderFilmstrip(captures);
  refreshAuditUI();

  state.rounds = [{
    round: 1,
    critique: `تم تحميل النموذج الجاهز: ${preset.title}. ${preset.summary}`,
    operations: preset.operations,
    score: state.currentAudit?.score ?? 100,
    captures,
    timestamp: Date.now()
  }];
  state.activeRoundIndex = 0;
  renderRoundsHistory();
  if (res.errors.length) toast(`تحذير في ${res.errors.length} عملية داخل النموذج.`, 'warn');
  else toast(`تم عرض «${preset.title}» (${res.applied.length} جزء).`, 'ok');
  setStatus(`جاهز — ${preset.title}`, 'ok');
}

function ensureKeyOrOpenSettings() {
  state.settings = loadSettings();
  if (!hasGeminiKey(state.settings)) {
    toast('أضف مفتاح Gemini API أولاً من نافذة الإعدادات.', 'warn');
    openModal('settingsModal');
    return false;
  }
  return true;
}

async function handleAnalyze() {
  if (!ensureKeyOrOpenSettings()) return;
  const userPrompt = $('promptInput').value.trim();
  if (!state.referenceImage && !userPrompt) {
    toast('ارفع صورة أنمي/بيت أو اكتب وصفاً للمجسم أولاً.', 'warn');
    return;
  }
  state.abortController = new AbortController();
  setBusy(true);
  setStatus('Gemini يحلل الصورة...', 'busy');
  setProgress(35, 'فحص الألوان والوضعية والمهارات المطلوبة...');
  try {
    const res = await analyzeReferenceImage({
      apiKey: state.settings.geminiApiKey,
      model: state.settings.geminiModel,
      imageBase64: state.referenceImage?.base64 || null,
      mimeType: state.referenceImage?.mimeType || 'image/jpeg',
      userPrompt,
      signal: state.abortController.signal
    });
    state.analysis = res;
    renderAnalysisCard();
    setStatus('اكتمل التحليل', 'ok');
    toast(`تم التحليل: ${res.title} (${CATEGORY_LABELS[res.category] || res.category})`, 'ok');
  } catch (err) {
    if (err.name === 'AbortError') {
      setStatus('تم الإيقاف', 'ready');
      toast('تم إيقاف التحليل.', 'info');
    } else {
      setStatus('خطأ بالتحليل', 'err');
      toast(err.message, 'err');
    }
  } finally {
    setBusy(false);
    setProgress(null);
  }
}

async function runSculptSession({ onlySingleRefine = false } = {}) {
  if (!ensureKeyOrOpenSettings()) return;
  const userPrompt = $('promptInput').value.trim();
  if (!onlySingleRefine && !state.referenceImage && !userPrompt) {
    toast('ارفع صورة أو اكتب وصف المجسم قبل بدء النحت.', 'warn');
    return;
  }
  state.abortController = new AbortController();
  setBusy(true);
  let sculptStage = 'البدء';
  try {
    const maxRounds = onlySingleRefine ? 1 : state.settings.maxRounds;
    if (!onlySingleRefine && !state.analysis) {
      sculptStage = 'تحليل الصورة أو الوصف';
      setStatus('تحليل أولي...', 'busy');
      setProgress(10, 'المرحلة 1: تحليل المرجع واختيار المهارات المناسبة...');
      state.analysis = await analyzeReferenceImage({
        apiKey: state.settings.geminiApiKey,
        model: state.settings.geminiModel,
        imageBase64: state.referenceImage?.base64 || null,
        mimeType: state.referenceImage?.mimeType || 'image/jpeg',
        userPrompt,
        signal: state.abortController.signal
      });
      renderAnalysisCard();
    }

    const startRound = onlySingleRefine ? state.rounds.length + 1 : 1;
    const totalRounds = onlySingleRefine ? startRound : maxRounds;
    if (!onlySingleRefine) {
      state.rounds = [];
      state.activeRoundIndex = -1;
      state.viewer.clearImported();
    }

    let previousCaptures = [];
    for (let i = 0; i < maxRounds; i++) {
      const roundNum = onlySingleRefine ? startRound : i + 1;
      const isRefinement = roundNum > 1;
      const pctBase = onlySingleRefine ? 25 : Math.round((i / maxRounds) * 85) + 12;
      setStatus(`جولة نحت ${roundNum}/${totalRounds}`, 'busy');
      setProgress(pctBase, isRefinement
        ? `جولة ${roundNum}: Gemini يفحص اللقطات الأربع ويصلّح العيوب...`
        : `جولة ${roundNum}: بناء المجسم الأولي بأدوات النحت والمهارات...`);

      const skills = state.skillsManager.selectRelevantSkills({
        category: state.analysis?.category || 'character',
        recommendedIds: state.analysis?.recommendedSkillIds || [],
        promptText: userPrompt,
        includeQA: isRefinement
      });
      const skillsText = state.skillsManager.buildSkillsInstruction(skills);
      const preCaptures = isRefinement
        ? (previousCaptures.length ? previousCaptures : state.viewer.captureMultiAngles())
        : [];
      const preAudit = isRefinement ? auditScene(state.viewer.getAuditRoot()) : null;
      const beforeScore = preAudit?.score ?? state.currentAudit?.score ?? 0;
      if (isRefinement) {
        setProgress(pctBase + 4, `Gemini يطابق لقطات الزوايا الأربع مع الصورة المرجعية ويُكمل الأجزاء الناقصة؛ الجودة ${beforeScore}/100، مع فحص التناظر والتداخل والألوان والنسب...`);
      } else {
        setProgress(pctBase + 4, `Gemini يخطط لبناء الجولة ${roundNum} بتفاصيل مطابقة للمرجع...`);
      }
      sculptStage = `طلب أوامر الجولة ${roundNum} من Gemini`;
      const aiRes = await runSculptRound({
        apiKey: state.settings.geminiApiKey,
        model: state.settings.geminiModel,
        commandMode: state.settings.commandMode,
        roundNumber: roundNum,
        totalRounds,
        userPrompt,
        analysis: state.analysis,
        skillsText,
        referenceImage: state.referenceImage,
        angleCaptures: preCaptures,
        auditReport: preAudit,
        signal: state.abortController.signal
      });

      const operations = Array.isArray(aiRes.operations) ? aiRes.operations : [];
      const hasOperations = operations.some((operation) =>
        operation && typeof operation === 'object' && typeof operation.op === 'string' && operation.op.trim()
      );
      const preAuditHasBlockers = preAudit?.issues.some((issue) =>
        issue.severity === 'critical'
        || ['PART_OVERLAP', 'FLOATING_PARTS', 'SCENE_FLOATING', 'SCENE_SUNKEN'].includes(issue.code)
      );
      const canFinishWithoutChanges = isRefinement
        && aiRes.done
        && hasValidFourViewCheck(aiRes.fourViewCheck)
        && beforeScore >= 92
        && !preAuditHasBlockers;
      if (!hasOperations && !canFinishWithoutChanges) {
        throw new Error(`Gemini لم يُرجع أوامر نحت قابلة للتطبيق في الجولة ${roundNum}. أعد المحاولة أو جرّب موديل Gemini آخر.`);
      }

      sculptStage = `تطبيق أوامر الجولة ${roundNum}`;
      let execRes;
      if ($('toggleStepBuild').checked) {
        execRes = await executeSculptOperationsStepByStep(
          state.viewer.modelRoot,
          operations,
          {
            shadingMode: state.viewer.shadingMode,
            showOutlines: state.viewer.showOutlines,
            signal: state.abortController.signal,
            stepDelayMs: 16,
            onStep: ({ index, total, operation }) => {
              const partName = operation?.id || operation?.targetId || operation?.op || 'جزء';
              const operationType = operation?.op || 'تعديل';
              const stepProgress = pctBase + 8 + (total ? (index / total) * Math.max(12, 68 / maxRounds) : 0);
              setStatus(`جولة ${roundNum}: ${partName}`, 'busy');
              setProgress(stepProgress, `بناء خطوة ${index}/${total}: ${partName} (${operationType}) — فحص هندسي مباشر`);
              if (index % 8 === 0 || index === total) refreshAuditUI();
            }
          }
        );
      } else {
        execRes = state.viewer.applyOperations(operations);
      }
      if (!execRes.applied.length && !canFinishWithoutChanges) {
        throw new Error(execRes.errors[0] || `لم ينتج عن الجولة ${roundNum} أي جزء قابل للتطبيق.`);
      }
      state.viewer.frameModel();
      const postCaptures = state.viewer.captureMultiAngles();
      previousCaptures = postCaptures;
      renderFilmstrip(postCaptures);
      refreshAuditUI();
      const changedParts = (execRes.applied || []).map((item) => item.id).filter(Boolean);
      state.rounds.push({
        round: roundNum,
        critique: aiRes.critique,
        reasoning: aiRes.reasoning,
        fourViewCheck: aiRes.fourViewCheck,
        operations: aiRes.operations,
        score: state.currentAudit?.score ?? 0,
        beforeScore,
        changedParts,
        report: state.currentAudit,
        captures: postCaptures,
        timestamp: Date.now()
      });
      state.activeRoundIndex = state.rounds.length - 1;
      renderRoundsHistory();
      if (execRes.errors.length > 0) console.warn('Sculpt op notes:', execRes.errors);
      setProgress(pctBase + Math.max(20, 78 / maxRounds), `انتهت الجولة ${roundNum}: الجودة ${beforeScore} ← ${state.currentAudit.score}/100. ${changedParts.length} جزءاً عُدّل أو أضيف.`);
      const hasCriticalIssues = state.currentAudit.issues.some((issue) => issue.severity === 'critical');
      const hasCompletionIssues = state.currentAudit.issues.some((issue) =>
        ['PART_OVERLAP', 'FLOATING_PARTS', 'SCENE_FLOATING', 'SCENE_SUNKEN'].includes(issue.code)
      );
      aiRes.done = Boolean(
        aiRes.done
        && aiRes.reasoning?.trim()
        && postCaptures.length === 4
        && isRefinement
        && hasValidFourViewCheck(aiRes.fourViewCheck)
        && state.currentAudit.score >= 92
        && !hasCriticalIssues
        && !hasCompletionIssues
      );
      if (aiRes.done && isRefinement) {
        toast(`أوقف Gemini التحسين بعد اجتياز الفحص (الجودة ${state.currentAudit.score}/100، بلا مشاكل حرجة).`, 'ok');
        break;
      }
    }

    setStatus(`اكتمل النحت (${state.currentAudit?.score ?? 0}/100)`, 'ok');
    setProgress(100, 'انتهت جلسة النحت بنجاح!');
    saveLastBlueprintQuietly();
    toast('انتهت جولات النحت! يمكنك مراجعة اللقطات أو تصدير GLB.', 'ok');
  } catch (err) {
    if (err.name === 'AbortError') {
      setStatus('تم الإيقاف', 'ready');
      toast('تم إيقاف جلسة النحت مع الحفاظ على آخر جولة مكتملة.', 'info');
    } else {
      console.error(`فشل النحت في مرحلة ${sculptStage}:`, err);
      setStatus('خطأ أثناء النحت', 'err');
      toast(`تعذّر ${sculptStage}: ${err.message}`, 'err');
    }
  } finally {
    setBusy(false);
    setTimeout(() => setProgress(null), 1200);
  }
}

async function handleExternal3D() {
  if (!state.referenceImage) {
    toast('ارفع صورة أنمي أولاً لإرسالها لمحرك Image-to-3D.', 'warn');
    return;
  }
  state.settings = loadSettings();
  state.abortController = new AbortController();
  setBusy(true);
  setStatus('تحويل خارجي...', 'busy');
  setProgress(25, 'إرسال الصورة لمحرك Image-to-3D...');
  try {
    const glbUrl = await submitExternalImageTo3D({
      provider: state.settings.imageTo3DProvider,
      apiUrl: state.settings.imageTo3DApiUrl,
      apiKey: state.settings.imageTo3DApiKey,
      imageBase64: state.referenceImage.base64,
      mimeType: state.referenceImage.mimeType,
      prompt: state.analysis?.imageTo3DPrompt || $('promptInput').value.trim(),
      onStatus: (msg) => setProgress(55, msg),
      signal: state.abortController.signal
    });
    setProgress(85, 'تحميل ملف GLB داخل العارض...');
    state.viewer.clearProcedural();
    await state.viewer.loadGLBFromUrl(glbUrl, 'ai-generated.glb');
    refreshAuditUI();
    renderFilmstrip(state.viewer.captureMultiAngles());
    setStatus('جاهز — GLB خارجي', 'ok');
    toast('تم استيراد المجسم من محرك 3D بنجاح!', 'ok');
  } catch (err) {
    setStatus('تنبيه ربط خارجي', 'err');
    toast(err.message, 'warn');
  } finally {
    setBusy(false);
    setProgress(null);
  }
}

function saveLastBlueprintQuietly() {
  try {
    const payload = {
      analysis: state.analysis,
      rounds: state.rounds.map((r) => ({
        round: r.round,
        critique: r.critique,
        reasoning: r.reasoning,
        operations: r.operations,
        score: r.score,
        beforeScore: r.beforeScore,
        report: r.report,
        timestamp: r.timestamp
      }))
    };
    localStorage.setItem(STORAGE_KEYS.LAST_BLUEPRINT, JSON.stringify(payload));
  } catch (_err) {
    // Skip if local storage quota is exceeded.
  }
}

function exportBlueprintJson() {
  if (state.rounds.length === 0) {
    toast('لا يوجد مخطط نحت لحفظه بعد.', 'warn');
    return;
  }
  const payload = {
    version: '1.0',
    title: state.analysis?.title || 'sculpt-blueprint',
    analysis: state.analysis,
    rounds: state.rounds.map((r) => ({
      round: r.round,
      critique: r.critique,
      reasoning: r.reasoning,
      operations: r.operations,
      score: r.score,
      beforeScore: r.beforeScore,
      report: r.report
    }))
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(state.analysis?.title || 'sculpt-blueprint').replace(/\s+/g, '_')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('تم حفظ ملف المخطط (JSON).', 'ok');
}

function openModal(id) {
  const m = $(id);
  if (m) m.hidden = false;
}
function closeModal(id) {
  const m = $(id);
  if (m) m.hidden = true;
}

function populateSettingsForm() {
  const s = loadSettings();
  state.settings = s;
  $('setBuildSpeed').value = s.buildSpeed;
  $('setProgressiveBuild').checked = s.progressiveBuild;
  $('setShading').value = s.defaultShading;
  $('setOutline').checked = s.autoCelOutline;
  $('setLighting').value = s.lightingMode;
  $('setRenderQuality').value = s.renderQuality;
}

function bindEvents() {
  $('btnExecuteManual').addEventListener('click', executeManualJson);
  $('btnUndoManual').addEventListener('click', undoManualExecution);
  $('btnClearManual').addEventListener('click', () => {
    $('manualJsonInput').value = '';
    $('manualAuditReport').textContent = 'تم مسح مربع الأوامر.';
    $('manualJsonInput').focus();
  });
  $('btnPasteManual').addEventListener('click', async () => {
    try {
      if (!navigator.clipboard?.readText) throw new Error('clipboard-unavailable');
      const text = await navigator.clipboard.readText();
      $('manualJsonInput').value = text;
      $('manualJsonInput').focus();
      toast('تم لصق النص من الحافظة.', 'ok');
    } catch (_error) {
      $('manualJsonInput').focus();
      toast('لم يسمح Safari بقراءة الحافظة مباشرة. اضغط مطولاً داخل مربع الأوامر واختر «لصق».', 'warn');
    }
  });
  $('btnShareViews').addEventListener('click', shareOrDownloadViews);
  $('btnAuditCopy').addEventListener('click', auditAndCopyReport);
  $('manualProgressiveBuild').checked = state.settings.progressiveBuild;
  $('manualBuildSpeed').value = state.settings.buildSpeed;

  $('btnStop').addEventListener('click', () => state.abortController?.abort());

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => loadPreset(btn.dataset.preset));
  });

  $('btnResetCam').addEventListener('click', () => state.viewer?.frameModel());
  $('btnCapture4').addEventListener('click', () => {
    if (!state.viewer) return;
    renderFilmstrip(state.viewer.captureMultiAngles());
    toast('تم تحديث لقطات الزوايا الأربع.', 'ok');
  });
  $('btnToggleWire').addEventListener('click', (e) => {
    state.wireframe = !state.wireframe;
    state.viewer?.setWireframe(state.wireframe);
    e.currentTarget.classList.toggle('active', state.wireframe);
  });
  $('btnToggleGrid').addEventListener('click', (e) => {
    state.gridVisible = !state.gridVisible;
    state.viewer?.toggleGrid(state.gridVisible);
    e.currentTarget.classList.toggle('active', state.gridVisible);
  });
  $('btnToggleRotate').addEventListener('click', (e) => {
    state.autoRotate = !state.autoRotate;
    state.viewer?.toggleAutoRotate(state.autoRotate);
    e.currentTarget.classList.toggle('active', state.autoRotate);
  });
  $('btnToggleToon').addEventListener('click', (e) => {
    const next = state.viewer.shadingMode === 'anime' ? 'standard' : 'anime';
    state.viewer.setShading(next, state.settings.autoCelOutline);
    e.currentTarget.classList.toggle('active', next === 'anime');
    toast(next === 'anime' ? 'وضع تظليل الأنمي (Cel-Shading)' : 'وضع التظليل القياسي (PBR)', 'info');
  });
  $('btnClearScene').addEventListener('click', () => {
    discardManualUndo();
    state.viewer.clearProcedural();
    state.viewer.clearImported();
    state.rounds = [];
    state.activeRoundIndex = -1;
    renderRoundsHistory();
    renderFilmstrip([]);
    refreshAuditUI();
    setStatus('المشهد فارغ', 'ready');
  });

  $('btnExportGlb').addEventListener('click', async () => {
    try {
      const name = (state.analysis?.title || 'sculpt-model').replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');
      const res = await state.viewer.exportToGLB(`${name}.glb`, false);
      toast(`تم تنزيل ${res.filename} (${Math.round(res.bytes / 1024)} KB)`, 'ok');
    } catch (err) {
      toast(err.message, 'warn');
    }
  });
  $('glbImport').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      discardManualUndo();
      setStatus('تحميل GLB...', 'busy');
      await state.viewer.loadGLBFromFile(f);
      refreshAuditUI();
      renderFilmstrip(state.viewer.captureMultiAngles());
      setStatus('جاهز — GLB محلي', 'ok');
      toast(`تم تحميل ${f.name} بنجاح!`, 'ok');
    } catch (err) {
      setStatus('خطأ بالتحميل', 'err');
      toast(err.message, 'err');
    } finally {
      e.target.value = '';
    }
  });
  $('btnExportJson').addEventListener('click', exportBlueprintJson);
  $('jsonImport').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (!Array.isArray(parsed.rounds) || parsed.rounds.length === 0) {
        throw new Error('ملف JSON لا يحتوي جولات نحت صالحة.');
      }
      state.analysis = parsed.analysis || null;
      state.rounds = parsed.rounds;
      renderAnalysisCard();
      restoreRound(state.rounds.length - 1);
      toast('تم استعادة المخطط من ملف JSON.', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      e.target.value = '';
    }
  });

  $('btnAddSkill').addEventListener('click', () => openModal('skillModal'));
  $('skillFileInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const txt = await f.text();
      state.skillsManager.importMarkdownText(f.name, txt);
      renderSkillsList();
      toast(`تم استيراد المهارة ${f.name}`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      e.target.value = '';
    }
  });
  $('btnSaveSkill').addEventListener('click', () => {
    const name = $('customSkillName').value.trim();
    const body = $('customSkillBody').value.trim();
    if (!name || !body) {
      toast('أدخل اسم المهارة ومحتواها أولاً.', 'warn');
      return;
    }
    state.skillsManager.addOrUpdateCustomSkill({
      name,
      category: $('customSkillCategory').value,
      keywords: $('customSkillKeywords').value,
      body
    });
    $('customSkillName').value = '';
    $('customSkillBody').value = '';
    $('customSkillKeywords').value = '';
    renderSkillsList();
    closeModal('skillModal');
    toast('تم حفظ المهارة المخصصة بنجاح!', 'ok');
  });

  $('btnOpenSettings').addEventListener('click', () => {
    populateSettingsForm();
    openModal('settingsModal');
  });
  $('btnSaveSettings').addEventListener('click', () => {
    state.settings = saveSettings({
      buildSpeed: $('setBuildSpeed').value,
      progressiveBuild: $('setProgressiveBuild').checked,
      defaultShading: $('setShading').value,
      autoCelOutline: $('setOutline').checked,
      lightingMode: $('setLighting').value,
      renderQuality: $('setRenderQuality').value
    });
    state.viewer?.setShading(state.settings.defaultShading, state.settings.autoCelOutline);
    state.viewer?.setLightingMode(state.settings.lightingMode);
    state.viewer?.setRenderQuality(state.settings.renderQuality);
    $('manualProgressiveBuild').checked = state.settings.progressiveBuild;
    $('manualBuildSpeed').value = state.settings.buildSpeed;
    closeModal('settingsModal');
    toast('تم حفظ إعدادات النحت والعرض محلياً.', 'ok');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.hidden = true;
    });
  });
  document.querySelectorAll('[data-panel-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.panelTab;
      document.querySelectorAll('[data-panel-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('[data-tab-pane]').forEach((p) => p.classList.toggle('active', p.dataset.tabPane === target));
    });
  });
  document.querySelectorAll('[data-mobile-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.mobileView;
      document.body.dataset.mobileView = view;
      document.querySelectorAll('[data-mobile-view]').forEach((b) => b.classList.toggle('active', b === btn));
      if (view === 'viewport') setTimeout(() => state.viewer?.handleResize(), 60);
    });
  });
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch (_err) {
      // Ignore service worker registration failures on development hosts.
    }
  }
}

async function init() {
  try {
    await state.skillsManager.init();
    renderSkillsList();
    const compactScreen = window.matchMedia('(max-width: 780px)').matches;
    const initialMobileView = compactScreen ? 'viewport' : 'input';
    document.body.dataset.mobileView = initialMobileView;
    const canvas = $('viewerCanvas');
    const container = $('viewportBox');
    state.viewer = new SculptViewer3D(canvas, container);
    state.viewer.setShading(state.settings.defaultShading, state.settings.autoCelOutline);
    state.viewer.setLightingMode(state.settings.lightingMode);
    state.viewer.setRenderQuality(state.settings.renderQuality);
    bindEvents();
    document.querySelectorAll('[data-mobile-view]').forEach((button) => {
      button.classList.toggle('active', button.dataset.mobileView === initialMobileView);
    });
    loadPreset('anime_hero');
    if (compactScreen) setTimeout(() => state.viewer?.handleResize(), 60);
    registerServiceWorker();
  } catch (err) {
    console.error(err);
    setStatus('خطأ تهيئة', 'err');
    const box = $('viewportBox');
    if (box) {
      box.innerHTML = `<div class="webgl-fallback">تعذر تشغيل عارض WebGL/Three.js: ${escapeHtml(err.message)}. تأكد من الاتصال بالإنترنت لتحميل مكتبة Three.js وتفعيل WebGL.</div>`;
    }
  }
}

init();
