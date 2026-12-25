/**
 * الثوابت والإعدادات الافتراضية ومخططات التحقق (Schemas) للمشروع.
 */
export const APP_VERSION = '1.0.0';

export const STORAGE_KEYS = {
  SETTINGS: 'sculpt_studio_settings_v1',
  CUSTOM_SKILLS: 'sculpt_studio_custom_skills_v1',
  DISABLED_SKILLS: 'sculpt_studio_disabled_skills_v1',
  LAST_BLUEPRINT: 'sculpt_studio_last_blueprint_v1'
};

export const DEFAULT_SETTINGS = {
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  commandMode: 'json',
  maxRounds: 3,
  autoCelOutline: true,
  defaultShading: 'anime',
  progressiveBuild: true,
  buildSpeed: 'medium',
  lightingMode: 'studio',
  renderQuality: 'balanced',
  imageTo3DProvider: 'custom_proxy',
  imageTo3DApiUrl: '',
  imageTo3DApiKey: ''
};

export const SUGGESTED_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (سريع ومتوازن — موصى به)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (تحليل ونحت أعمق)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (بديل خفيف)' }
];

export const MATERIAL_PRESETS = [
  'anime_toon',
  'anime_skin',
  'anime_hair',
  'matte',
  'wood',
  'stone',
  'metal',
  'glass',
  'emissive'
];

export const OP_TYPES = [
  'clear_scene',
  'add_primitive',
  'add_curve_tube',
  'add_lathe',
  'add_extrude',
  'add_metaball_sculpt',
  'add_anime_face_decal',
  'update_part',
  'delete_part',
  'mirror_part'
];

export const PRIMITIVE_SHAPES = [
  'box',
  'rounded_box',
  'sphere',
  'ellipsoid',
  'cylinder',
  'cone',
  'torus',
  'capsule',
  'pyramid',
  'gable_roof',
  'arch'
];

export const CATEGORY_LABELS = {
  character: 'شخصية أنمي',
  house: 'بيت / عمارة',
  prop: 'غرض / سلاح',
  creature: 'كائن / حيوان',
  vehicle: 'مركبة'
};

export function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeHex(hex, fallback = '#94a3b8') {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return '#' + trimmed[1] + trimmed[1] + trimmed[2] + trimmed[2] + trimmed[3] + trimmed[3];
  }
  return fallback;
}

export function sanitizeVec3(arr, fallback = [0, 0, 0], min = -20, max = 20) {
  if (!Array.isArray(arr) || arr.length < 3) return [...fallback];
  return [
    clamp(arr[0], min, max),
    clamp(arr[1], min, max),
    clamp(arr[2], min, max)
  ];
}

export function sanitizeId(id, fallbackPrefix = 'part') {
  if (typeof id !== 'string') return `${fallbackPrefix}_${Math.random().toString(36).slice(2, 7)}`;
  const cleaned = id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return cleaned || `${fallbackPrefix}_${Math.random().toString(36).slice(2, 7)}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function degToRad(deg) {
  return (Number(deg) || 0) * (Math.PI / 180);
}

/**
 * Schema موحّد لعمليات النحت لتوجيه Gemini بـ Structured Outputs أو Function Calling.
 */
export const SCULPT_SYSTEM_CONTRACT = `
نظام الإحداثيات في Three.js:
- Y هو المحور الرأسي والأرض عند Y = 0 (كل مجسم يجب أن يلامس Y = 0).
- +Z هو الأمام (الوجه الأمامي للشخصية أو باب البيت).
- X = 0 هو محور التماثل (اليمين +X، اليسار -X).
- الدورانات (rotation) بالدرجات [rx, ry, rz].
- الألوان بصيغة Hex مثل "#f6d5c0".

الحد العملي ذكي لا ثابت: ابنِ الأجزاء الأساسية والتفاصيل الظاهرة بدقة في الجولة الأولى (عادة 30–55 عملية)، واستخدم mirror_part للأجزاء المتناظرة؛ في المراجعات أرسل الفروق اللازمة فقط لإكمال التفاصيل وتصحيح الأخطاء، دون إعادة بناء الأجزاء السليمة.
1. { "op": "clear_scene" }
2. { "op": "add_primitive", "id": "name", "parent": "optional_group", "shape": "box|rounded_box|sphere|ellipsoid|cylinder|cone|torus|capsule|pyramid|gable_roof|arch", "pos": [x,y,z], "rot": [rx,ry,rz], "scale": [sx,sy,sz], "color": "#hex", "material": "anime_toon|anime_skin|anime_hair|matte|wood|stone|metal|glass|emissive", "params": { "radiusTop":0.2, "radiusBottom":0.25, "height":1, "radius":0.3, "tube":0.06, "width":1, "depth":1, "bevel":0.05, "archWidth":0.8, "archHeight":1.3, "roofWidth":2.4, "roofHeight":0.9, "roofDepth":2.2, "thickness":0.2 } }
3. { "op": "add_curve_tube", "id": "hair_bang_1", "points": [[x,y,z],...], "radiusStart": 0.08, "radiusEnd": 0.008, "flatRatio": 0.45, "segments": 14, "radialSegments": 8, "color": "#hex", "material": "anime_hair" }
4. { "op": "add_lathe", "id": "skirt", "profile": [[r,y],...], "pos": [x,y,z], "rot": [rx,ry,rz], "scale": [1,1,1], "segments": 20, "color": "#hex", "material": "anime_toon" }
5. { "op": "add_extrude", "id": "sword_blade", "outline": [[x,y],...], "depth": 0.06, "bevel": 0.02, "pos": [x,y,z], "rot": [rx,ry,rz], "scale": [1,1,1], "color": "#hex", "material": "metal" }
6. { "op": "add_metaball_sculpt", "id": "bush_01", "pos": [x,y,z], "scale": [sx,sy,sz], "resolution": 28, "blobs": [{ "pos": [x,y,z], "radius": 0.35, "weight": 1.0 }], "color": "#hex", "material": "anime_toon" }
   ملاحظة: إحداثيات blobs.pos محلية داخل [-0.6, +0.6] ونصف القطر radius داخل [0.1, 0.7].
7. { "op": "add_anime_face_decal", "id": "face_main", "pos": [x,y,z], "radius": 0.305, "irisColor": "#4f46e5", "hairColor": "#1e293b", "skinTone": "#fde2d4", "expression": "smile|calm|confident|surprised|cat" }
8. { "op": "update_part", "id": "existing_id", "pos": [x,y,z], "rot": [rx,ry,rz], "scale": [sx,sy,sz], "color": "#hex", "material": "..." }
9. { "op": "delete_part", "id": "existing_id" }
10. { "op": "mirror_part", "sourceId": "arm_L", "targetId": "arm_R" }
`;
