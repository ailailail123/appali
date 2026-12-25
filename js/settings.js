/**
 * إدارة الإعدادات ومفاتيح API محلياً داخل localStorage فقط.
 * لا يتم رفع أو تضمين أي مفتاح في الكود المصدري أو في ملفات التصدير.
 */
import { STORAGE_KEYS, DEFAULT_SETTINGS, clamp } from './config.js';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      maxRounds: clamp(parsed.maxRounds ?? DEFAULT_SETTINGS.maxRounds, 1, 6),
      commandMode: parsed.commandMode === 'function_calling' ? 'function_calling' : 'json',
      defaultShading: parsed.defaultShading === 'standard' ? 'standard' : 'anime',
      autoCelOutline: parsed.autoCelOutline !== false,
      progressiveBuild: parsed.progressiveBuild !== false,
      buildSpeed: ['fast', 'medium', 'detailed'].includes(parsed.buildSpeed) ? parsed.buildSpeed : 'medium',
      lightingMode: parsed.lightingMode === 'soft' ? 'soft' : 'studio',
      renderQuality: parsed.renderQuality === 'high' ? 'high' : 'balanced'
    };
  } catch (err) {
    console.warn('تعذر قراءة الإعدادات المحلية، تم استخدام الافتراضي:', err);
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial) {
  const current = loadSettings();
  const next = {
    ...current,
    ...partial,
    geminiApiKey: typeof (partial.geminiApiKey ?? current.geminiApiKey) === 'string'
      ? (partial.geminiApiKey ?? current.geminiApiKey).trim()
      : '',
    geminiModel: typeof (partial.geminiModel ?? current.geminiModel) === 'string'
      ? (partial.geminiModel ?? current.geminiModel).trim() || DEFAULT_SETTINGS.geminiModel
      : DEFAULT_SETTINGS.geminiModel,
    maxRounds: clamp(partial.maxRounds ?? current.maxRounds, 1, 6)
  };
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
  } catch (err) {
    console.error('تعذر حفظ الإعدادات:', err);
    throw new Error('المساحة المحلية ممتلئة أو محظورة في المتصفح.');
  }
  return next;
}

export function clearApiKeys() {
  return saveSettings({
    geminiApiKey: '',
    imageTo3DApiKey: ''
  });
}

export function hasGeminiKey(settings = loadSettings()) {
  return Boolean(settings.geminiApiKey && settings.geminiApiKey.trim().length >= 10);
}
