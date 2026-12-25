/**
 * نماذج عرض جاهزة مبنية بنفس أدوات النحت (executeSculptOperations)
 * لاختبار العارض، الفحص التلقائي، اللقطات الأربعة، وتصدير GLB فوراً بدون مفتاح API.
 */
export const PRESET_MODELS = {
  anime_hero: {
    id: 'anime_hero',
    title: 'شخصية أنمي (تجربة النحت بالخصل)',
    category: 'character',
    summary: 'مبنية بـ LatheGeometry للجسم والتنورة، وخصل شعر مدبّبة عبر CatmullRomCurve3، وعيون أنمي CanvasTexture، مع التناظر التلقائي.',
    operations: [
      { op: 'clear_scene' },
      { op: 'add_primitive', id: 'shoe_L', shape: 'rounded_box', pos: [-0.14, 0.08, 0.04], params: { width: 0.17, height: 0.15, depth: 0.28, bevel: 0.05 }, color: '#272030', material: 'anime_toon' },
      { op: 'mirror_part', sourceId: 'shoe_L', targetId: 'shoe_R' },
      { op: 'add_primitive', id: 'sock_L', shape: 'cylinder', pos: [-0.14, 0.25, 0], params: { radiusTop: 0.075, radiusBottom: 0.068, height: 0.24 }, color: '#1e293b', material: 'anime_toon' },
      { op: 'mirror_part', sourceId: 'sock_L', targetId: 'sock_R' },
      { op: 'add_primitive', id: 'leg_L', shape: 'cylinder', pos: [-0.14, 0.56, 0], params: { radiusTop: 0.082, radiusBottom: 0.072, height: 0.44 }, color: '#fde2d4', material: 'anime_skin' },
      { op: 'mirror_part', sourceId: 'leg_L', targetId: 'leg_R' },
      { op: 'add_lathe', id: 'skirt', pos: [0, 0.68, 0], segments: 24, profile: [[0.42, 0.0], [0.36, 0.16], [0.27, 0.34], [0.19, 0.45], [0.02, 0.46]], color: '#1e293b', material: 'anime_toon' },
      { op: 'add_primitive', id: 'belt_ribbon', shape: 'torus', pos: [0, 1.11, 0], rot: [90, 0, 0], scale: [1, 0.85, 0.7], params: { radius: 0.2, tube: 0.03 }, color: '#dc2626', material: 'anime_toon' },
      { op: 'add_lathe', id: 'torso', pos: [0, 1.09, 0], segments: 22, profile: [[0.18, 0], [0.17, 0.14], [0.23, 0.34], [0.20, 0.48], [0.08, 0.54], [0.02, 0.54]], color: '#f8fafc', material: 'anime_toon' },
      { op: 'add_primitive', id: 'jacket_coat', shape: 'cylinder', pos: [0, 1.33, -0.02], params: { radiusTop: 0.235, radiusBottom: 0.20, height: 0.42 }, color: '#111827', material: 'anime_toon' },
      { op: 'add_extrude', id: 'tie_front', pos: [0, 1.35, 0.21], outline: [[-0.04, 0.18], [0.04, 0.18], [0.06, -0.14], [0, -0.22], [-0.06, -0.14]], depth: 0.02, bevel: 0.008, color: '#e11d48', material: 'anime_toon' },
      { op: 'add_primitive', id: 'collar_trim', shape: 'torus', pos: [0, 1.56, 0.01], rot: [82, 0, 0], params: { radius: 0.16, tube: 0.032 }, color: '#e11d48', material: 'anime_toon' },
      { op: 'add_primitive', id: 'shoulder_L', shape: 'sphere', pos: [-0.26, 1.50, 0], params: { radius: 0.09 }, color: '#111827', material: 'anime_toon' },
      { op: 'mirror_part', sourceId: 'shoulder_L', targetId: 'shoulder_R' },
      { op: 'add_primitive', id: 'arm_L', shape: 'capsule', pos: [-0.36, 1.26, 0], rot: [0, 0, -24], params: { radius: 0.06, height: 0.42 }, color: '#111827', material: 'anime_toon' },
      { op: 'mirror_part', sourceId: 'arm_L', targetId: 'arm_R' },
      { op: 'add_primitive', id: 'hand_L', shape: 'sphere', pos: [-0.47, 1.02, 0.02], params: { radius: 0.06 }, color: '#fde2d4', material: 'anime_skin' },
      { op: 'mirror_part', sourceId: 'hand_L', targetId: 'hand_R' },
      { op: 'add_primitive', id: 'neck', shape: 'cylinder', pos: [0, 1.65, 0], params: { radiusTop: 0.068, radiusBottom: 0.075, height: 0.18 }, color: '#fde2d4', material: 'anime_skin' },
      { op: 'add_primitive', id: 'head', shape: 'ellipsoid', pos: [0, 1.98, 0], scale: [1.02, 1.0, 0.96], params: { radius: 0.305 }, color: '#fde2d4', material: 'anime_skin' },
      { op: 'add_anime_face_decal', id: 'face_main', pos: [0, 1.98, 0], scale: [1.028, 1.0, 0.975], radius: 0.307, spanH: 1.22, spanV: 0.96, irisColor: '#f59e0b', hairColor: '#3f1d2e', skinTone: '#fde2d4', expression: 'confident' },
      { op: 'add_primitive', id: 'hair_cap', shape: 'sphere', pos: [0, 2.04, -0.04], scale: [1.06, 0.98, 1.04], params: { radius: 0.32 }, color: '#b91c4a', material: 'anime_hair' },
      { op: 'add_curve_tube', id: 'bang_center', points: [[0, 2.33, 0.08], [0, 2.24, 0.28], [0.02, 2.09, 0.335], [0.03, 1.97, 0.31]], radiusStart: 0.082, radiusEnd: 0.008, flatRatio: 0.42, color: '#be123c', material: 'anime_hair' },
      { op: 'add_curve_tube', id: 'bang_mid_L', points: [[-0.08, 2.32, 0.1], [-0.12, 2.2, 0.28], [-0.14, 2.07, 0.325], [-0.11, 1.94, 0.295]], radiusStart: 0.075, radiusEnd: 0.008, flatRatio: 0.42, color: '#9f1239', material: 'anime_hair' },
      { op: 'mirror_part', sourceId: 'bang_mid_L', targetId: 'bang_mid_R' },
      { op: 'add_curve_tube', id: 'bang_outer_L', points: [[-0.18, 2.27, 0.08], [-0.25, 2.13, 0.23], [-0.27, 1.95, 0.24], [-0.22, 1.76, 0.18]], radiusStart: 0.08, radiusEnd: 0.009, flatRatio: 0.4, color: '#9f1239', material: 'anime_hair' },
      { op: 'mirror_part', sourceId: 'bang_outer_L', targetId: 'bang_outer_R' },
      { op: 'add_curve_tube', id: 'hair_side_L', points: [[-0.25, 2.15, 0.05], [-0.34, 1.9, 0.1], [-0.33, 1.56, 0.09], [-0.29, 1.32, 0.04]], radiusStart: 0.095, radiusEnd: 0.012, flatRatio: 0.5, color: '#be123c', material: 'anime_hair' },
      { op: 'mirror_part', sourceId: 'hair_side_L', targetId: 'hair_side_R' },
      { op: 'add_curve_tube', id: 'hair_back_center', points: [[0, 2.22, -0.26], [0, 1.92, -0.37], [0, 1.55, -0.38], [0, 1.18, -0.31]], radiusStart: 0.17, radiusEnd: 0.03, flatRatio: 0.35, color: '#9f1239', material: 'anime_hair' },
      { op: 'add_curve_tube', id: 'hair_back_L', points: [[-0.16, 2.18, -0.22], [-0.24, 1.88, -0.33], [-0.27, 1.5, -0.32], [-0.22, 1.2, -0.25]], radiusStart: 0.13, radiusEnd: 0.018, flatRatio: 0.42, color: '#be123c', material: 'anime_hair' },
      { op: 'mirror_part', sourceId: 'hair_back_L', targetId: 'hair_back_R' },
      { op: 'add_curve_tube', id: 'ahoge', points: [[0, 2.34, 0.02], [0.06, 2.52, 0.0], [0.16, 2.54, 0.04], [0.22, 2.43, 0.06]], radiusStart: 0.032, radiusEnd: 0.005, flatRatio: 0.55, color: '#e11d48', material: 'anime_hair' }
    ]
  },
  anime_house: {
    id: 'anime_house',
    title: 'بيت أنمي ياباني مع حديقة',
    category: 'house',
    summary: 'منزل بطابق واحد مع أساس وأعمدة خشبية وسقف جملوني متدلّي وقوس مدخل وشجيرات عضوية عبر MarchingCubes.',
    operations: [
      { op: 'clear_scene' },
      { op: 'add_primitive', id: 'ground_grass', shape: 'rounded_box', pos: [0, 0.06, 0], params: { width: 5.2, height: 0.12, depth: 4.8, bevel: 0.04 }, color: '#4d7c0f', material: 'matte' },
      { op: 'add_primitive', id: 'foundation', shape: 'rounded_box', pos: [0, 0.22, -0.15], params: { width: 3.1, height: 0.24, depth: 2.5, bevel: 0.04 }, color: '#64748b', material: 'stone' },
      { op: 'add_primitive', id: 'wall_main', shape: 'box', pos: [0, 1.15, -0.15], params: { width: 2.8, height: 1.66, depth: 2.2 }, color: '#f8fafc', material: 'matte' },
      { op: 'add_primitive', id: 'pillar_front_L', shape: 'box', pos: [-1.38, 1.15, 0.93], params: { width: 0.16, height: 1.72, depth: 0.16 }, color: '#5c3a21', material: 'wood' },
      { op: 'mirror_part', sourceId: 'pillar_front_L', targetId: 'pillar_front_R' },
      { op: 'add_primitive', id: 'pillar_back_L', shape: 'box', pos: [-1.38, 1.15, -1.23], params: { width: 0.16, height: 1.72, depth: 0.16 }, color: '#5c3a21', material: 'wood' },
      { op: 'mirror_part', sourceId: 'pillar_back_L', targetId: 'pillar_back_R' },
      { op: 'add_primitive', id: 'roof_main', shape: 'gable_roof', pos: [0, 1.98, -0.15], params: { roofWidth: 3.55, roofHeight: 1.15, roofDepth: 2.85 }, color: '#1e3a5f', material: 'anime_toon' },
      { op: 'add_primitive', id: 'roof_ridge', shape: 'box', pos: [0, 3.17, -0.15], params: { width: 0.18, height: 0.12, depth: 2.98 }, color: '#0f172a', material: 'metal' },
      { op: 'add_primitive', id: 'chimney', shape: 'rounded_box', pos: [0.85, 2.75, -0.65], params: { width: 0.42, height: 1.05, depth: 0.42, bevel: 0.03 }, color: '#7f1d1d', material: 'stone' },
      { op: 'add_primitive', id: 'door_arch', shape: 'arch', pos: [0, 0.34, 1.0], params: { archWidth: 0.68, archHeight: 1.25, thickness: 0.16 }, color: '#5c3a21', material: 'wood' },
      { op: 'add_primitive', id: 'door_panel', shape: 'rounded_box', pos: [0, 0.85, 0.96], params: { width: 0.64, height: 1.02, depth: 0.08, bevel: 0.02 }, color: '#7c4a26', material: 'wood' },
      { op: 'add_primitive', id: 'door_knob', shape: 'sphere', pos: [0.22, 0.86, 1.03], params: { radius: 0.04 }, color: '#f59e0b', material: 'metal' },
      { op: 'add_primitive', id: 'step_01', shape: 'rounded_box', pos: [0, 0.21, 1.22], params: { width: 1.05, height: 0.16, depth: 0.42, bevel: 0.03 }, color: '#94a3b8', material: 'stone' },
      { op: 'add_primitive', id: 'path_stone_1', shape: 'rounded_box', pos: [0, 0.13, 1.66], params: { width: 0.62, height: 0.05, depth: 0.32, bevel: 0.02 }, color: '#cbd5e1', material: 'stone' },
      { op: 'add_primitive', id: 'path_stone_2', shape: 'rounded_box', pos: [0.12, 0.13, 2.08], params: { width: 0.56, height: 0.05, depth: 0.3, bevel: 0.02 }, color: '#cbd5e1', material: 'stone' },
      { op: 'add_primitive', id: 'window_frame_L', shape: 'rounded_box', pos: [-0.88, 1.24, 0.97], params: { width: 0.64, height: 0.68, depth: 0.1, bevel: 0.02 }, color: '#5c3a21', material: 'wood' },
      { op: 'mirror_part', sourceId: 'window_frame_L', targetId: 'window_frame_R' },
      { op: 'add_primitive', id: 'window_glass_L', shape: 'box', pos: [-0.88, 1.24, 1.01], params: { width: 0.52, height: 0.56, depth: 0.05 }, color: '#fde68a', material: 'emissive' },
      { op: 'mirror_part', sourceId: 'window_glass_L', targetId: 'window_glass_R' },
      { op: 'add_metaball_sculpt', id: 'bush_L', pos: [-1.72, 0.48, 1.05], scale: [0.85, 0.65, 0.85], resolution: 24, blobs: [{ pos: [-0.25, 0, 0], radius: 0.46 }, { pos: [0.22, -0.05, 0.1], radius: 0.4 }, { pos: [0, 0.2, -0.1], radius: 0.42 }], color: '#22c55e', material: 'anime_toon' },
      { op: 'mirror_part', sourceId: 'bush_L', targetId: 'bush_R' },
      { op: 'add_primitive', id: 'lantern_post_L', shape: 'cylinder', pos: [-0.72, 0.48, 1.38], params: { radiusTop: 0.04, radiusBottom: 0.05, height: 0.72 }, color: '#334155', material: 'metal' },
      { op: 'add_primitive', id: 'lantern_glow_L', shape: 'sphere', pos: [-0.72, 0.88, 1.38], params: { radius: 0.11 }, color: '#fef08a', material: 'emissive' }
    ]
  },
  anime_sword: {
    id: 'anime_sword',
    title: 'سيف خيالي متوهج على قاعدة',
    category: 'prop',
    summary: 'نصل مشطوف عبر ExtrudeGeometry ومقبض lathe وشرائط ملفوفة عبر CatmullRomCurve3.',
    operations: [
      { op: 'clear_scene' },
      { op: 'add_lathe', id: 'stand_base', pos: [0, 0, 0], segments: 24, profile: [[0.65, 0.0], [0.62, 0.14], [0.45, 0.28], [0.35, 0.42], [0.02, 0.44]], color: '#1e293b', material: 'stone' },
      { op: 'add_lathe', id: 'pommel', pos: [0, 0.44, 0], segments: 20, profile: [[0.04, 0], [0.13, 0.08], [0.09, 0.18], [0.06, 0.24]], color: '#f59e0b', material: 'metal' },
      { op: 'add_primitive', id: 'grip', shape: 'cylinder', pos: [0, 0.94, 0], params: { radiusTop: 0.058, radiusBottom: 0.052, height: 0.56 }, color: '#312e81', material: 'anime_toon' },
      { op: 'add_curve_tube', id: 'grip_wrap', points: [[0.06, 0.7, 0], [0, 0.8, 0.065], [-0.06, 0.92, 0], [0, 1.04, -0.065], [0.06, 1.15, 0]], radiusStart: 0.024, radiusEnd: 0.018, flatRatio: 0.55, color: '#e11d48', material: 'anime_toon' },
      { op: 'add_extrude', id: 'guard', pos: [0, 1.24, 0], outline: [[-0.46, -0.03], [-0.22, -0.08], [0.22, -0.08], [0.46, -0.03], [0.38, 0.08], [0.12, 0.05], [0, 0.12], [-0.12, 0.05], [-0.38, 0.08]], depth: 0.09, bevel: 0.02, color: '#f59e0b', material: 'metal' },
      { op: 'add_primitive', id: 'guard_gem', shape: 'pyramid', pos: [0, 1.26, 0.075], rot: [90, 0, 0], scale: [1, 1, 0.5], params: { radius: 0.085, height: 0.12 }, color: '#38bdf8', material: 'emissive' },
      { op: 'add_extrude', id: 'blade_main', pos: [0, 1.32, 0], outline: [[-0.10, 0], [0.10, 0], [0.085, 1.55], [0, 1.92], [-0.085, 1.55]], depth: 0.035, bevel: 0.015, color: '#e2e8f0', material: 'metal' },
      { op: 'add_extrude', id: 'blade_core', pos: [0, 1.42, 0.024], outline: [[-0.024, 0], [0.024, 0], [0.016, 1.25], [0, 1.45], [-0.016, 1.25]], depth: 0.015, bevel: 0.005, color: '#38bdf8', material: 'emissive' }
    ]
  }
};
