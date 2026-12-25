/**
 * عميل Gemini REST v1beta المباشر من المتصفح (BYOK):
 * - اختبار المفتاح وجلب الموديلات المتاحة تلقائياً
 * - تحليل الصورة المرجعية وفحص صلاحيتها (A-Pose، خلفية، ألوان، نصائح)
 * - توليد وتنقيح أوامر النحت (يدعم وضعي Structured JSON و Function Calling)
 */
import { SCULPT_SYSTEM_CONTRACT } from './config.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const SCULPT_VECTOR_SCHEMA = {
  type: 'ARRAY',
  items: { type: 'NUMBER' },
  minItems: 3,
  maxItems: 3
};
const SCULPT_POINT_LIST_SCHEMA = {
  type: 'ARRAY',
  items: { type: 'ARRAY', items: { type: 'NUMBER' } }
};
const SCULPT_OPERATION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    op: {
      type: 'STRING',
      enum: ['clear_scene', 'add_primitive', 'add_curve_tube', 'add_lathe', 'add_extrude',
        'add_metaball_sculpt', 'add_anime_face_decal', 'update_part', 'delete_part', 'mirror_part']
    },
    id: { type: 'STRING' },
    parent: { type: 'STRING' },
    sourceId: { type: 'STRING' },
    targetId: { type: 'STRING' },
    shape: {
      type: 'STRING',
      enum: ['box', 'rounded_box', 'sphere', 'ellipsoid', 'cylinder', 'cone', 'torus', 'capsule',
        'pyramid', 'gable_roof', 'arch']
    },
    pos: SCULPT_VECTOR_SCHEMA,
    rot: SCULPT_VECTOR_SCHEMA,
    scale: SCULPT_VECTOR_SCHEMA,
    color: { type: 'STRING' },
    material: {
      type: 'STRING',
      enum: ['anime_toon', 'anime_skin', 'anime_hair', 'matte', 'wood', 'stone', 'metal', 'glass', 'emissive']
    },
    params: {
      type: 'OBJECT',
      properties: {
        radiusTop: { type: 'NUMBER' },
        radiusBottom: { type: 'NUMBER' },
        height: { type: 'NUMBER' },
        radius: { type: 'NUMBER' },
        tube: { type: 'NUMBER' },
        width: { type: 'NUMBER' },
        depth: { type: 'NUMBER' },
        bevel: { type: 'NUMBER' },
        archWidth: { type: 'NUMBER' },
        archHeight: { type: 'NUMBER' },
        roofWidth: { type: 'NUMBER' },
        roofHeight: { type: 'NUMBER' },
        roofDepth: { type: 'NUMBER' },
        thickness: { type: 'NUMBER' }
      }
    },
    points: SCULPT_POINT_LIST_SCHEMA,
    radiusStart: { type: 'NUMBER' },
    radiusEnd: { type: 'NUMBER' },
    flatRatio: { type: 'NUMBER' },
    segments: { type: 'INTEGER' },
    radialSegments: { type: 'INTEGER' },
    profile: SCULPT_POINT_LIST_SCHEMA,
    outline: SCULPT_POINT_LIST_SCHEMA,
    depth: { type: 'NUMBER' },
    bevel: { type: 'NUMBER' },
    resolution: { type: 'INTEGER' },
    isolation: { type: 'NUMBER' },
    subtract: { type: 'NUMBER' },
    blobs: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          pos: SCULPT_VECTOR_SCHEMA,
          radius: { type: 'NUMBER' },
          weight: { type: 'NUMBER' }
        },
        required: ['pos']
      }
    },
    irisColor: { type: 'STRING' },
    hairColor: { type: 'STRING' },
    skinTone: { type: 'STRING' },
    expression: { type: 'STRING', enum: ['smile', 'calm', 'confident', 'surprised', 'cat'] },
    spanH: { type: 'NUMBER' },
    spanV: { type: 'NUMBER' },
    radius: { type: 'NUMBER' }
  },
  required: ['op']
};

export async function resizeImageToBase64(file, maxDim = 1536, quality = 0.92) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف ليس صورة صالحة.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({
          dataUrl,
          base64: dataUrl.split(',')[1],
          mimeType: 'image/jpeg',
          width,
          height
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function resizeBase64Image(image, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('تعذر تجهيز الصورة المرجعية لجولة المراجعة.'));
    img.onload = () => {
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * ratio));
      const height = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
    };
    img.src = `data:${image.mimeType || 'image/jpeg'};base64,${image.base64}`;
  });
}

function createContactSheet(angleCaptures) {
  const labels = {
    front: 'أمام',
    three_quarter: '3/4',
    side: 'جانب',
    back: 'خلف'
  };
  const views = ['front', 'three_quarter', 'side', 'back'].map((id) =>
    angleCaptures.find((capture) => capture.id === id)
  );
  if (views.some((view) => !view?.base64)) {
    throw new Error('تعذر إنشاء شبكة الزوايا الأربع: إحدى اللقطات غير متوفرة.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  return Promise.all(views.map((view, index) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('تعذر قراءة إحدى لقطات الزوايا الأربع.'));
    image.onload = () => {
      const x = index % 2 * 512;
      const y = Math.floor(index / 2) * 512;
      ctx.drawImage(image, x, y, 512, 512);
      ctx.font = 'bold 24px sans-serif';
      ctx.textBaseline = 'top';
      const label = labels[view.id];
      const labelWidth = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(15, 20, 32, 0.82)';
      ctx.fillRect(x + 12, y + 12, labelWidth + 20, 38);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, x + 22, y + 18);
      resolve();
    };
    image.src = `data:${view.mimeType || 'image/jpeg'};base64,${view.base64}`;
  }))).then(() => {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    return { base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' };
  });
}

function parseApiError(status, bodyText) {
  let message = `خطأ من Gemini API (رمز ${status}).`;
  try {
    const json = JSON.parse(bodyText);
    const raw = json?.error?.message || '';
    if (status === 400 && /API key|API_KEY_INVALID/i.test(raw)) {
      return 'مفتاح Gemini API غير صحيح. تأكد من نسخه بالكامل من Google AI Studio.';
    }
    if (status === 403) return 'المفتاح لا يملك صلاحية الوصول أو محظور على هذا النطاق.';
    if (status === 404) return 'اسم الموديل غير متاح حالياً. اضغط «جلب الموديلات المتاحة» واختر موديل شغال.';
    if (status === 429) return 'انتهت الحصة المؤقتة (Quota / Rate Limit). انتظر دقيقة أو قلّل عدد الجولات.';
    if (raw) message = raw;
  } catch (_err) {
    // Keep the default message when the response is not JSON.
  }
  return message;
}

function extractJsonSafely(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('أعاد Gemini رداً فارغاً.');
  try {
    return JSON.parse(raw);
  } catch (_e) {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1].trim());
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) return JSON.parse(raw.slice(start, end + 1));
    throw new Error('تعذر قراءة JSON من رد Gemini. حاول مرة أخرى أو بدّل إلى موديل Pro/Flash.');
  }
}

export async function listAvailableModels(apiKey, signal) {
  if (!apiKey) throw new Error('أدخل مفتاح Gemini API أولاً.');
  const res = await fetch(`${API_BASE}/models?key=${encodeURIComponent(apiKey)}`, { signal });
  if (!res.ok) throw new Error(parseApiError(res.status, await res.text()));
  const data = await res.json();
  return (data.models || [])
    .filter((m) => {
      const name = m.name.replace(/^models\//, '');
      return (m.supportedGenerationMethods || []).includes('generateContent')
        && /gemini/i.test(name)
        && !/(tts|audio|image|embedding|live|robotics|computer-use|veo|imagen|learnlm)/i.test(name);
    })
    .map((m) => ({
      id: m.name.replace(/^models\//, ''),
      label: m.displayName || m.name.replace(/^models\//, '')
    }))
    .sort((a, b) => {
      const rank = (id) => {
        if (/^gemini-\d+(?:\.\d+)?-flash(?:-\d{3})?$/i.test(id)) return 0;
        if (/^gemini-\d+(?:\.\d+)?-pro(?:-\d{3})?$/i.test(id)) return 1;
        return 2;
      };
      const categoryOrder = rank(a.id) - rank(b.id);
      return categoryOrder || (categoryOrder === 0 && rank(a.id) < 2
        ? b.id.localeCompare(a.id, undefined, { numeric: true })
        : 0);
    });
}

async function callGenerateContent({ apiKey, model, payload, signal }) {
  const cleanModel = (model || 'gemini-2.5-flash').replace(/^models\//, '');
  const url = `${API_BASE}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal
  });
  if (!res.ok) {
    const error = new Error(parseApiError(res.status, await res.text()));
    error.status = res.status;
    throw error;
  }
  const data = await res.json();
  const candidate = data?.candidates?.[0];
  if (!candidate) {
    const blockReason = data?.promptFeedback?.blockReason;
    throw new Error(blockReason ? `تم حظر الطلب (${blockReason}).` : 'لم يُعد Gemini أي نتيجة.');
  }
  if (candidate.finishReason === 'MAX_TOKENS') {
    throw new Error('وصل رد Gemini إلى حد الطول قبل اكتماله. خفّض تفاصيل الطلب أو استخدم موديل أسرع.');
  }
  return candidate;
}

export async function testGeminiConnection(apiKey, model) {
  const candidate = await callGenerateContent({
    apiKey,
    model,
    payload: {
      contents: [{ parts: [{ text: 'أجب بكلمة واحدة فقط: جاهز' }] }],
      generationConfig: { maxOutputTokens: 16, temperature: 0 }
    }
  });
  const text = candidate.content?.parts?.[0]?.text || 'جاهز';
  return text.trim();
}

export async function analyzeReferenceImage({ apiKey, model, imageBase64, mimeType, userPrompt = '', signal }) {
  const systemText = `أنت خبير نمذجة ثلاثية الأبعاد وفنان أنمي.
مهمتك فحص الصورة المرفوعة (إن وُجدت) ووصف المستخدم وإرجاع JSON منظّم فقط باللغة العربية (باستثناء imageTo3DPrompt باللغة الإنجليزية).
احصر في visibleDetails جميع العناصر المرئية بوضوح، كبيرة كانت أو صغيرة. واستنتج بذكاء كل جزء مخفي أو غير واضح أو مقطوع في inferredMissingParts، مع وصف طريقة إكماله منطقياً بما يلائم سياق الصورة وطرازها وأبعاد المجسم؛ لا تترك الأطراف أو الأسطح أو الخلفيات مبتورة.`;

  const schema = {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      category: { type: 'STRING', enum: ['character', 'house', 'prop', 'creature', 'vehicle'] },
      imageQuality: { type: 'STRING', enum: ['excellent', 'good', 'warning', 'poor'] },
      poseDetected: { type: 'STRING', enum: ['front_a_pose', 'front_t_pose', 'three_quarter', 'side', 'action', 'object_view', 'unclear'] },
      warnings: { type: 'ARRAY', items: { type: 'STRING' } },
      visibleDetails: { type: 'ARRAY', items: { type: 'STRING' } },
      inferredMissingParts: { type: 'ARRAY', items: { type: 'STRING' } },
      palette: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { name: { type: 'STRING' }, hex: { type: 'STRING' } },
          required: ['name', 'hex']
        }
      },
      recommendedSkillIds: { type: 'ARRAY', items: { type: 'STRING' } },
      planSummary: { type: 'STRING' },
      imageTo3DPrompt: { type: 'STRING' }
    },
    required: ['title', 'category', 'imageQuality', 'warnings', 'visibleDetails', 'inferredMissingParts', 'palette', 'recommendedSkillIds', 'planSummary', 'imageTo3DPrompt']
  };

  const parts = [];
  if (imageBase64) parts.push({ inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } });
  parts.push({
    text: `حلّل هذا المرجع لبناء مجسم 3D في موقعنا.
وصف المستخدم: ${userPrompt || '(بدون وصف إضافي)'}
أدرج جميع التفاصيل المرئية في visibleDetails، وكل جزء مخفي أو غير واضح أو مقطوع وكيفية إكماله سياقياً في inferredMissingParts.
معرّفات المهارات المتاحة: anime-character, hair-curves, architecture, weapons-props, refinement-qa, efficient-sculpting, multi-view-qa.
أرجع JSON يطابق المخطط بدقة.`
  });

  const candidate = await callGenerateContent({
    apiKey,
    model,
    signal,
    payload: {
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json',
        responseSchema: schema
      }
    }
  });
  const text = (candidate.content?.parts || []).map((p) => p.text || '').join('');
  return extractJsonSafely(text);
}

const SCULPT_FUNCTION_DECLARATION = {
  name: 'apply_sculpt_round',
  description: 'ينفّذ دفعة أوامر نحت ثلاثية الأبعاد داخل Three.js (بناء أولي أو تعديل جولة مراجعة).',
  parameters: {
    type: 'OBJECT',
    properties: {
      critique: { type: 'STRING', description: 'سطر عربي واحد موجز بأهم تعديل.' },
      reasoning: { type: 'STRING', description: 'سطر واحد موجز عن الفحص والاستنتاج.' },
      done: { type: 'BOOLEAN', description: 'true إذا أصبح المجسم متقناً ولا يحتاج جولة إضافية.' },
      operationsJson: { type: 'STRING', description: 'مصفوفة JSON صالحة تحتوي عمليات النحت المدعومة (operations).' },
      fourViewCheck: {
        type: 'OBJECT',
        description: 'تقرير مطابقة الزوايا الأربع مع الصورة المرجعية الأصلية، مطلوب في جولات المراجعة.',
        properties: {
          frontMatch: { type: 'STRING', description: 'سطر موجز: التطابق وأهم فرق.' },
          threeQuarterMatch: { type: 'STRING', description: 'سطر موجز: التطابق وأهم فرق.' },
          sideMatch: { type: 'STRING', description: 'سطر موجز: التطابق وأهم فرق.' },
          backMatch: { type: 'STRING', description: 'سطر موجز: التطابق وأهم فرق.' },
          missingDetailsFixed: { type: 'ARRAY', items: { type: 'STRING' }, description: 'قائمة موجزة بالتفاصيل المصححة.' },
          matchScore: { type: 'NUMBER', minimum: 0, maximum: 100, description: 'دقة مطابقة المجسم للصورة المرجعية من 0 إلى 100.' }
        },
        required: ['frontMatch', 'threeQuarterMatch', 'sideMatch', 'backMatch', 'missingDetailsFixed', 'matchScore']
      }
    },
    required: ['critique', 'reasoning', 'done', 'operationsJson']
  }
};

export async function runSculptRound({
  apiKey,
  model,
  commandMode = 'json',
  roundNumber = 1,
  totalRounds = 3,
  userPrompt = '',
  analysis = null,
  skillsText = '',
  referenceImage = null,
  angleCaptures = [],
  auditReport = null,
  signal
}) {
  const isRefinement = roundNumber > 1;
  const systemText = `أنت نحّات ثلاثي الأبعاد محترف تعمل داخل محرك Three.js.
${SCULPT_SYSTEM_CONTRACT}

--- المهارات المفعّلة لهذا المجسم (اتبعها بدقة) ---
${skillsText}

قواعد صارمة:
- إذا كانت الجولة 1: ابدأ بـ { "op": "clear_scene" } وابنِ مجسماً غنياً بالتفاصيل الدقيقة ومطابقاً للمرجع. استخدم 30–55 عملية واضحة ومختلفة للأجسام والشخصيات المعقدة، ولا تتجاوز 70 إلا لضرورة بصرية حقيقية؛ فضّل الأشكال المركبة والتناظر على أجزاء مكررة، مع إبقاء المجسم مرتبطاً بالأرض Y = 0.
- طابق كل تفصيل ظاهر في الصورة المرجعية: تسريحة الشعر وخصلاته المتفرقة، لون العينين، الياقة، الأزرار، الحزام، الحذاء، الإكسسوارات، الحواف، النقوش، الألوان والنسب. مثّل التفاصيل الصغيرة بأجزاء منفصلة مسماة وهندسة مناسبة ولا تتجاهلها لصالح شكل عام.
- الصورة الأصلية أولاً: الصورة المرجعية الأصلية هي المرجع الأعلى المطلق (Ground Truth). إذا تعارضت أو بهتت لقطات الزوايا الأربع، فلا تتنازل عن أي تفصيل موجود في الصورة الأصلية؛ انسخ كل تفصيل ولون ونسبة وشكل من الصورة الأصلية بدقة هندسية إلى جميع الجهات الأربع.
- الإكمال المنطقي إلزامي: أكمل هندسياً كل عنصر يظهر جزئياً أو ينقطع في الصورة (مثل درج مقطوع، حائط بلا ظهر، سقف غير مكتمل، شعر خلفي مخفي، يد أو حافة مقطوعة) بشكل متكامل ومنطقي يناسب أسلوب الصورة وأبعاد المجسم؛ لا تترك أي جزء ناقصاً أو معلقاً أو بلا خلفية.
- قائمتا visibleDetails و inferredMissingParts إلزاميتان في كل جولة (1+): أنجز كل بند؛ لخّص في reasoning الفحص والاستنتاج في سطر واحد.
- في المراجعة (2+) افحص الزوايا الأربع منفردة، وأصلح كل نقص في operations؛ اجعل كل حقل fourViewCheck سطراً قصيراً عن التطابق وأهم فرق.
- يُمنع منعاً باتاً تعيين done = true ما لم يتحقق جميع ما يلي: fourViewCheck.matchScore >= 90؛ ودرجة الفحص الهندسي (Auto-Audit) >= 92 دون أي مشاكل critical؛ والتأكد من عدم وجود أي عنصر مفقود أو مقطوع في الزوايا front و3/4 وside وback. إن تعذر التحقق أو لم يتحقق شرط، أعد done = false.
- لشخصيات الأنمي: استخدم add_anime_face_decal للوجه، وadd_curve_tube المدبّبة (flatRatio 0.4) لخصل الشعر، وmirror_part للأطراف المتناظرة.
- للبيوت: استخدم gable_roof و arch والنوافذ المضيئة emissive و add_metaball_sculpt للشجيرات.
- ${isRefinement ? 'وضع الفروق فقط (إلزامي): أرسل عمليات الإصلاح/الإضافة/الحذف/العكس فقط باستخدام update_part وعمليات add_* وdelete_part وmirror_part؛ لا تعِد إنشاء أو كتابة أي جزء موجود سليم، ولا تستخدم clear_scene. أكمل بدقة كل بند ناقص في visibleDetails و inferredMissingParts. استخدم mirror_part دائماً للأجزاء المتناظرة (أطراف، أحذية، أذنان، خصل جانبية، إكسسوارات) بدلاً من تكرار إحداثيات الجانبين. اجعل critique وreasoning وكل نقطة في fourViewCheck سطراً قصيراً مباشراً.' : 'في الجولة الأولى أنشئ جميع الأجزاء الأساسية والتفاصيل الظاهرة بدقة، مع استخدام mirror_part للتناظر.'}
- أجب بالعربية فقط في حقل critique.`;

  const userParts = [];
  const refinementReferenceImage = isRefinement && referenceImage?.base64
    ? await resizeBase64Image(referenceImage, 1280, 0.90)
    : referenceImage;
  if (refinementReferenceImage?.base64) {
    userParts.push({ text: 'الصورة المرجعية الأصلية (المرجع الأساسي الأعلى):' });
    userParts.push({ inlineData: { mimeType: refinementReferenceImage.mimeType || 'image/jpeg', data: refinementReferenceImage.base64 } });
  }
  if (isRefinement) {
    const contactSheet = angleCaptures.contactSheet || await createContactSheet(angleCaptures);
    userParts.push({ text: 'شبكة الزوايا الأربع للمجسم (أمام، 3/4، جانب، خلف):' });
    userParts.push({ inlineData: { mimeType: contactSheet.mimeType || 'image/jpeg', data: contactSheet.base64 } });
  }

  const promptLines = [
    `الجولة الحالية: ${roundNumber} من ${totalRounds} (${isRefinement ? 'مراجعة وتحسين بصري وهندسي' : 'بناء أولي متكامل'})`,
    `طلب المستخدم: ${userPrompt || analysis?.title || 'مجسم ثلاثي الأبعاد'}`
  ];
  if (analysis) {
    promptLines.push(`خطة التحليل: ${analysis.planSummary}`);
    const visibleDetails = Array.isArray(analysis.visibleDetails) ? analysis.visibleDetails : [];
    const inferredMissingParts = Array.isArray(analysis.inferredMissingParts) ? analysis.inferredMissingParts : [];
    promptLines.push(`\n--- قائمة المهام الإلزامية: التفاصيل المرصودة (visibleDetails) ---\n${visibleDetails.map((item, index) => `${index + 1}. ${item}`).join('\n') || 'لا توجد تفاصيل محددة؛ افحص المرجع بنفسك وأكمل كل ما يظهر فيه.'}`);
    promptLines.push(`\n--- قائمة المهام الإلزامية: الأجزاء المستنتجة وإكمالها (inferredMissingParts) ---\n${inferredMissingParts.map((item, index) => `${index + 1}. ${item}`).join('\n') || 'لا توجد أجزاء محددة؛ استنتج وأكمل أي جزء مخفي أو مقطوع من سياق المرجع.'}`);
    if (Array.isArray(analysis.palette) && analysis.palette.length > 0) {
      promptLines.push(`لوحة الألوان: ${analysis.palette.map((c) => `${c.name}:${c.hex}`).join(', ')}`);
    }
  }
  if (isRefinement && auditReport) {
    promptLines.push(`\n--- تقرير الفحص الهندسي التلقائي (Auto-Audit) ---\n${auditReport.summaryText}`);
    const compactParts = (auditReport.parts || []).slice(0, 45).map(
      (p) => `${p.id} (${p.op}) center=${JSON.stringify(p.center)} size=${JSON.stringify(p.size)} color=${p.color}`
    );
    promptLines.push(`\n--- الأجزاء الموجودة حالياً ---\n${compactParts.join('\n')}`);
  }

  if (commandMode === 'function_calling') {
    promptLines.push('\nاستدعِ الأداة apply_sculpt_round ومرّر operationsJson كمصفوفة JSON صالحة.');
    const functionDeclaration = {
      ...SCULPT_FUNCTION_DECLARATION,
      parameters: {
        ...SCULPT_FUNCTION_DECLARATION.parameters,
        required: isRefinement
          ? [...SCULPT_FUNCTION_DECLARATION.parameters.required, 'fourViewCheck']
          : SCULPT_FUNCTION_DECLARATION.parameters.required
      }
    };
    userParts.push({ text: promptLines.join('\n') });
    const candidate = await callGenerateContent({
      apiKey,
      model,
      signal,
      payload: {
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [{ role: 'user', parts: userParts }],
        tools: [{ functionDeclarations: [functionDeclaration] }],
        toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['apply_sculpt_round'] } },
        generationConfig: { temperature: isRefinement ? 0.35 : 0.45, maxOutputTokens: 12288 }
      }
    });
    const fnPart = (candidate.content?.parts || []).find((p) => p.functionCall);
    if (fnPart?.functionCall?.args) {
      const args = fnPart.functionCall.args;
      const ops = typeof args.operationsJson === 'string'
        ? extractJsonSafely(args.operationsJson.trim().startsWith('[')
          ? `{"operations":${args.operationsJson}}`
          : args.operationsJson)
        : args.operationsJson;
      return {
        critique: args.critique || 'تم تطبيق التعديلات عبر Function Calling.',
        reasoning: args.reasoning || '',
        done: Boolean(args.done),
        fourViewCheck: args.fourViewCheck || null,
        operations: Array.isArray(ops) ? ops : (ops?.operations || [])
      };
    }
    const txt = (candidate.content?.parts || []).map((p) => p.text || '').join('');
    const parsed = extractJsonSafely(txt);
    return {
      critique: parsed.critique || 'تم تطبيق الجولة.',
      reasoning: parsed.reasoning || '',
      done: Boolean(parsed.done),
      fourViewCheck: parsed.fourViewCheck || null,
      operations: Array.isArray(parsed.operations) ? parsed.operations : []
    };
  }

  const fourViewOutput = isRefinement ? `  "fourViewCheck": {
    "frontMatch": "مقارنة الأمام...",
    "threeQuarterMatch": "مقارنة 3/4...",
    "sideMatch": "مقارنة الجانب...",
    "backMatch": "مقارنة الخلف...",
    "missingDetailsFixed": [],
    "matchScore": 0
  },
` : '';
  promptLines.push(`\nأرجع JSON فقط بهذا الشكل بالضبط:
{
  "critique": "سطر واحد: أهم تعديل",
  "reasoning": "سطر واحد: خلاصة الفحص والاستنتاج",
${fourViewOutput}
  "done": false,
  "operations": [ ... ]
}`);
  userParts.push({ text: promptLines.join('\n') });
  const temperature = isRefinement ? 0.35 : 0.45;
  const jsonPayload = {
    systemInstruction: { parts: [{ text: systemText }] },
    contents: [{ role: 'user', parts: userParts }],
    generationConfig: {
      temperature,
      maxOutputTokens: 12288,
      responseMimeType: 'application/json',
      responseSchema: {
          type: 'OBJECT',
          properties: {
            critique: { type: 'STRING' },
            reasoning: { type: 'STRING' },
            done: { type: 'BOOLEAN' },
            operations: { type: 'ARRAY', items: SCULPT_OPERATION_SCHEMA },
            ...(isRefinement ? {
              fourViewCheck: SCULPT_FUNCTION_DECLARATION.parameters.properties.fourViewCheck
            } : {})
          },
          required: [
            'critique',
            'reasoning',
            'done',
            'operations',
            ...(isRefinement ? ['fourViewCheck'] : [])
          ]
        }
      }
  };
  let candidate;
  let schemaFallbackUsed = false;
  try {
    candidate = await callGenerateContent({ apiKey, model, signal, payload: jsonPayload });
  } catch (error) {
    if (error.status !== 400 || /مفتاح Gemini API غير صحيح|API key|API_KEY_INVALID/i.test(error.message)) throw error;
    console.warn('Gemini rejected the structured sculpt request; retrying once without its response schema.', error);
    schemaFallbackUsed = true;
    const { responseSchema: _ignored, ...fallbackConfig } = jsonPayload.generationConfig;
    candidate = await callGenerateContent({
      apiKey,
      model,
      signal,
      payload: { ...jsonPayload, generationConfig: fallbackConfig }
    });
  }

  const parseCandidate = (response) => {
    const text = (response.content?.parts || []).map((part) => part.text || '').join('');
    return extractJsonSafely(text);
  };
  let parsed = parseCandidate(candidate);
  const hasUsableOperations = (value) => Array.isArray(value?.operations)
    && value.operations.some((operation) => operation && typeof operation.op === 'string' && operation.op.trim());
  const canFinishWithoutOperations = (value) => {
    const score = Number(value?.fourViewCheck?.matchScore);
    const noBlockingIssues = !(auditReport?.issues || []).some((issue) =>
      issue.severity === 'critical'
      || ['PART_OVERLAP', 'FLOATING_PARTS', 'SCENE_FLOATING', 'SCENE_SUNKEN'].includes(issue.code)
    );
    return isRefinement
      && value?.done
      && Number.isFinite(score)
      && score >= 90
      && score <= 100
      && auditReport?.score >= 92
      && noBlockingIssues;
  };
  if (!schemaFallbackUsed && !hasUsableOperations(parsed) && !canFinishWithoutOperations(parsed)) {
    console.warn('Gemini returned no usable sculpt operations; retrying once without the response schema.');
    const { responseSchema: _ignored, ...fallbackConfig } = jsonPayload.generationConfig;
    candidate = await callGenerateContent({
      apiKey,
      model,
      signal,
      payload: { ...jsonPayload, generationConfig: fallbackConfig }
    });
    parsed = parseCandidate(candidate);
  }

  return {
    critique: parsed.critique || (isRefinement ? 'تم تحسين المجسم.' : 'تم بناء المجسم الأولي.'),
    reasoning: parsed.reasoning || '',
    done: Boolean(parsed.done),
    fourViewCheck: parsed.fourViewCheck || null,
    operations: Array.isArray(parsed.operations) ? parsed.operations : []
  };
}
