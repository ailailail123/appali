/**
 * إدارة مكتبة مهارات النحت بصيغة Markdown، مع مهارات مدمجة ومهارات مخصصة.
 */
import { STORAGE_KEYS } from './config.js';

const BUILTIN_FILES = [
  'anime-character.md',
  'hair-curves.md',
  'architecture.md',
  'weapons-props.md',
  'refinement-qa.md',
  'efficient-sculpting.md',
  'multi-view-qa.md'
];

const FALLBACK_MARKDOWN = {
  'anime-character': '---\nid: anime-character\nname: شخصيات الأنمي والنسب التشريحية\ncategory: character\nkeywords: [anime, character, انمي, شخصية]\n---\n# نحت شخصيات الأنمي\nحافظ على محور X=0، واجعل القدمين تلامسان الأرض عند Y=0. ابنِ الرأس والجذع والأطراف بأجزاء واضحة، واستخدم add_anime_face_decal للوجه. أنشئ الطرف الأيسر ثم استخدم mirror_part للطرف الأيمن.',
  'hair-curves': '---\nid: hair-curves\nname: خصل الشعر المنحنية للأنمي\ncategory: character\nkeywords: [hair, bangs, شعر, خصل, غرة]\n---\n# شعر الأنمي\nاستخدم طبقات خصل منفصلة باستخدام add_curve_tube مع radiusEnd صغير وflatRatio بين 0.35 و0.55. اترك العينين ظاهرتين وثبت جذور الخصل داخل hair_cap.',
  architecture: '---\nid: architecture\nname: العمارة والبيوت والغرف\ncategory: house\nkeywords: [house, building, roof, بيت, منزل, بناء]\n---\n# نحت المباني\nابدأ بأساس يلامس الأرض، ثم الجدران والسقف المتدلّي باستخدام gable_roof. أضف إطارات للأبواب والنوافذ وتفاصيل محيطة، وسمّ الأجزاء بأسماء واضحة.',
  'weapons-props': '---\nid: weapons-props\nname: الأسلحة والأغراض والإكسسوارات\ncategory: prop\nkeywords: [sword, weapon, سيف, سلاح, غرض]\n---\n# نحت الأسلحة والأغراض\nاستخدم add_extrude للنصال والأشكال المسطحة، وadd_lathe للأجسام الدوّارة، وadd_curve_tube للمقابض والأشرطة. اجعل الغرض متوازناً وملامساً للأرض أو مثبتاً على حامل.',
  'refinement-qa': '---\nid: refinement-qa\nname: عين النحّات والمراجعة البصرية\ncategory: qa\nkeywords: [qa, audit, refine, مراجعة, تصحيح, فحص]\n---\n# المراجعة والتحسين\nراجع اللقطات الأربع وتقرير الفحص. أصلح الأجزاء الطائرة والتناظر والنسب أولاً، ولا تستخدم clear_scene في جولة التحسين إلا عند الضرورة.',
  'efficient-sculpting': '---\nid: efficient-sculpting\nname: بناء مجسمات فعّال ومطابق\ncategory: general\nkeywords: [sculpt, model, build, نحت, مجسم, بناء]\n---\n# بناء فعّال من المرجع\nابدأ بالكتل الكبيرة والصورة الظلية والنسب، ثم أضف التفاصيل المميزة فقط. اجمع الأجزاء المتوافقة، واستعمل mirror_part للتناظر، وتجنب التكرار والخصل أو الزخارف التي لا يثبتها المرجع. استهدف 30–55 عملية ذات معنى للمجسم المعقد، وارفع العدد فقط عند الحاجة. استخدم metaball بدقة متوسطة، ولا تهدم المشهد في جولات التحسين.',
  'multi-view-qa': '---\nid: multi-view-qa\nname: فحص المجسم من أربع زوايا\ncategory: qa\nkeywords: [multi-view, front, side, back, زاوية, أمام, جانب, خلف, مراجعة]\n---\n# فحص متوازن للزوايا\nافحص أمام و3/4 وجانب وخلف باستخدام المجسم نفسه والمقياس نفسه. قارن الشكل الظلي والحجم والنسب والعمق والملامح المرئية، ثم سجل الفروقات حسب شدتها وأصلح كل فرق واضح. ابدأ بالفحص المحايد قبل تحسين الإضاءة والخامة، وأعد اللقطات بعد كل تعديل كبير. لا تدّعِ التطابق إذا غابت زاوية أو تعارض المرجع.'
};

function parseFrontmatter(raw, fallbackId = 'custom') {
  const text = String(raw || '').trim();
  const meta = { id: fallbackId, name: fallbackId, category: 'general', keywords: [] };
  let body = text;
  const match = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (match) {
    body = match[2].trim();
    for (const line of match[1].split('\n')) {
      const index = line.indexOf(':');
      if (index < 0) continue;
      const key = line.slice(0, index).trim();
      const value = line.slice(index + 1).trim();
      if (key === 'id') meta.id = value;
      else if (key === 'name') meta.name = value;
      else if (key === 'category') meta.category = value;
      else if (key === 'keywords') {
        meta.keywords = value.replace(/^\[|\]$/g, '').split(',').map((word) => word.trim().toLowerCase()).filter(Boolean);
      }
    }
  }
  return { ...meta, content: body, raw: text };
}

export class SkillsManager {
  constructor() {
    this.builtinSkills = [];
    this.customSkills = [];
    this.disabledIds = new Set();
    this.loaded = false;
  }

  async init() {
    this._loadDisabled();
    this._loadCustom();
    await this._loadBuiltins();
    this.loaded = true;
    return this.getAllSkills();
  }

  async _loadBuiltins() {
    this.builtinSkills = await Promise.all(BUILTIN_FILES.map(async (file) => {
      const id = file.replace(/\.md$/i, '');
      let raw = '';
      try {
        const response = await fetch(`./skills/${file}`, { cache: 'no-cache' });
        if (response.ok) raw = await response.text();
      } catch (_err) {
        // Use embedded markdown when offline or served without a local file host.
      }
      if (!raw) raw = FALLBACK_MARKDOWN[id] || '';
      return raw ? { ...parseFrontmatter(raw, id), source: 'builtin' } : null;
    })).then((skills) => skills.filter(Boolean));
  }

  _loadCustom() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_SKILLS);
      const items = raw ? JSON.parse(raw) : [];
      this.customSkills = Array.isArray(items)
        ? items.map((item) => ({ ...parseFrontmatter(item.raw || item.content, item.id), source: 'custom' }))
        : [];
    } catch (_err) {
      this.customSkills = [];
    }
  }

  _saveCustom() {
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOM_SKILLS, JSON.stringify(this.customSkills.map(({ id, raw }) => ({ id, raw }))));
    } catch (_err) {
      throw new Error('تعذر حفظ المهارة المخصصة في المتصفح.');
    }
  }

  _loadDisabled() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DISABLED_SKILLS);
      const items = raw ? JSON.parse(raw) : [];
      this.disabledIds = new Set(Array.isArray(items) ? items : []);
    } catch (_err) {
      this.disabledIds = new Set();
    }
  }

  _saveDisabled() {
    try {
      localStorage.setItem(STORAGE_KEYS.DISABLED_SKILLS, JSON.stringify([...this.disabledIds]));
    } catch (_err) {
      // Disabled skill preferences are non-critical.
    }
  }

  getAllSkills() {
    return [...this.builtinSkills, ...this.customSkills].map((skill) => ({
      ...skill,
      enabled: !this.disabledIds.has(skill.id)
    }));
  }

  toggleSkill(id, enabled) {
    if (enabled) this.disabledIds.delete(id);
    else this.disabledIds.add(id);
    this._saveDisabled();
  }

  addOrUpdateCustomSkill({ id, name, category = 'general', keywords = [], body }) {
    const cleanId = (id || `custom_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const cleanName = String(name || cleanId).trim();
    const words = Array.isArray(keywords) ? keywords : String(keywords || '').split(',').map((word) => word.trim()).filter(Boolean);
    const raw = `---\nid: ${cleanId}\nname: ${cleanName}\ncategory: ${category}\nkeywords: [${words.join(', ')}]\n---\n${String(body || '').trim()}`;
    const parsed = parseFrontmatter(raw, cleanId);
    const index = this.customSkills.findIndex((skill) => skill.id === cleanId);
    const entry = { ...parsed, source: 'custom' };
    if (index >= 0) this.customSkills[index] = entry;
    else this.customSkills.push(entry);
    this.disabledIds.delete(cleanId);
    this._saveDisabled();
    this._saveCustom();
    return parsed;
  }

  importMarkdownText(filename, rawText) {
    const baseId = String(filename || 'imported_skill').replace(/\.md$/i, '').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const parsed = parseFrontmatter(rawText, baseId);
    const finalId = parsed.id || baseId;
    const raw = String(rawText).trim().startsWith('---')
      ? String(rawText).trim()
      : `---\nid: ${finalId}\nname: ${parsed.name || baseId}\ncategory: custom\nkeywords: []\n---\n${String(rawText).trim()}`;
    const entry = { ...parseFrontmatter(raw, finalId), source: 'custom' };
    const index = this.customSkills.findIndex((skill) => skill.id === finalId);
    if (index >= 0) this.customSkills[index] = entry;
    else this.customSkills.push(entry);
    this.disabledIds.delete(finalId);
    this._saveDisabled();
    this._saveCustom();
    return entry;
  }

  deleteCustomSkill(id) {
    this.customSkills = this.customSkills.filter((skill) => skill.id !== id);
    this.disabledIds.delete(id);
    this._saveDisabled();
    this._saveCustom();
  }

  selectRelevantSkills({ category = 'character', recommendedIds = [], promptText = '', includeQA = false } = {}) {
    const active = this.getAllSkills().filter((skill) => skill.enabled);
    const selected = new Map();
    const prompt = String(promptText || '').toLowerCase();
    for (const skill of active) {
      if (recommendedIds.includes(skill.id) || skill.category === category) selected.set(skill.id, skill);
      if (skill.id === 'efficient-sculpting') selected.set(skill.id, skill);
      if (category === 'character' && skill.id === 'hair-curves') selected.set(skill.id, skill);
      if (includeQA && (skill.id === 'refinement-qa' || skill.id === 'multi-view-qa' || skill.category === 'qa')) selected.set(skill.id, skill);
      if (skill.source === 'custom' && skill.category === 'general') selected.set(skill.id, skill);
      if (skill.keywords.some((keyword) => keyword && prompt.includes(keyword))) selected.set(skill.id, skill);
    }
    if (!selected.size && active.length) selected.set(active[0].id, active[0]);
    return [...selected.values()];
  }

  buildSkillsInstruction(skills) {
    if (!skills?.length) return '';
    return skills.map((skill) => `=== SKILL: ${skill.name} (${skill.id}) ===\n${skill.content}`).join('\n\n');
  }
}
