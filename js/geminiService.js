/**
 * عميل Gemini REST v1beta المباشر من المتصفح (BYOK):
 * - اختبار المفتاح وجلب الموديلات المتاحة تلقائياً
 * - تحليل الصورة المرجعية وفحص صلاحيتها (A-Pose، خلفية، ألوان، نصائح)
 * - توليد وتنقيح أوامر النحت (يدعم وضعي Structured JSON و Function Calling)
 */
import { SCULPT_SYSTEM_CONTRACT } from './config.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export async function resizeImageToBase64(file, maxDim = 1024, quality = 0.85) {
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
  if (!res.ok) throw new Error(parseApiError(res.status, await res.text()));
  const data = await res.json();
  const candidate = data?.candidates?.[0];
  if (!candidate) {
    const blockReason = data?.promptFeedback?.blockReason;
    throw new Error(blockReason ? `تم حظر الطلب (${blockReason}).` : 'لم يُعد Gemini أي نتيجة.');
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
مهمتك فحص الصورة المرفوعة (إن وُجدت) ووصف المستخدم وإرجاع JSON منظّم فقط باللغة العربية (باستثناء imageTo3DPrompt باللغة الإنجليزية).`;

  const schema = {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      category: { type: 'STRING', enum: ['character', 'house', 'prop', 'creature', 'vehicle'] },
      imageQuality: { type: 'STRING', enum: ['excellent', 'good', 'warning', 'poor'] },
      poseDetected: { type: 'STRING', enum: ['front_a_pose', 'front_t_pose', 'three_quarter', 'side', 'action', 'object_view', 'unclear'] },
      warnings: { type: 'ARRAY', items: { type: 'STRING' } },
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
    required: ['title', 'category', 'imageQuality', 'warnings', 'palette', 'recommendedSkillIds', 'planSummary', 'imageTo3DPrompt']
  };

  const parts = [];
  if (imageBase64) parts.push({ inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } });
  parts.push({
    text: `حلّل هذا المرجع لبناء مجسم 3D في موقعنا.
وصف المستخدم: ${userPrompt || '(بدون وصف إضافي)'}
معرّفات المهارات المتاحة: anime-character, hair-curves, architecture, weapons-props, refinement-qa.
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
      critique: { type: 'STRING', description: 'شرح مختصر بالعربية للتحسينات أو الأخطاء التي أُصلحت في هذه الجولة.' },
      done: { type: 'BOOLEAN', description: 'true إذا أصبح المجسم متقناً ولا يحتاج جولة إضافية.' },
      operationsJson: { type: 'STRING', description: 'مصفوفة JSON صالحة تحتوي عمليات النحت المدعومة (operations).' }
    },
    required: ['critique', 'operationsJson']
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
  const isRefinement = roundNumber > 1 && angleCaptures.length > 0;
  const systemText = `أنت نحّات ثلاثي الأبعاد محترف تعمل داخل محرك Three.js.
${SCULPT_SYSTEM_CONTRACT}

--- المهارات المفعّلة لهذا المجسم (اتبعها بدقة) ---
${skillsText}

قواعد صارمة:
- إذا كانت الجولة 1: ابدأ بـ { "op": "clear_scene" } وابنِ مجسماً غنياً جداً بالتفاصيل الدقيقة ومطابقاً للمرجع، لا تكتفِ بأشكال بدائية عامة. استخدم 45–90 عملية على الأقل للأجسام والشخصيات المعقدة، ويمكن زيادة العدد حتى 120، مع إبقاء المجسم مرتبطاً بالأرض Y = 0.
- طابق كل تفصيل ظاهر في الصورة المرجعية: تسريحة الشعر وخصلاته المتفرقة، لون العينين، الياقة، الأزرار، الحزام، الحذاء، الإكسسوارات، الحواف، النقوش، الألوان والنسب. مثّل التفاصيل الصغيرة بأجزاء منفصلة مسماة وهندسة مناسبة ولا تتجاهلها لصالح شكل عام.
- إذا كانت جولة مراجعة (2+): انظر بدقة في لقطات الـ 4 زوايا وتقرير الفحص الهندسي، ولا تحذف المشهد بالكامل. راجع قائمة الأجزاء الناقصة التفاصيل، والتناظر المكسور، والأجزاء الطائرة أو الغاطسة والمتداخلة، وفروقات الألوان والنسب عن الصورة المرجعية؛ أصلح كل مشكلة وأضف التفاصيل الناقصة عبر update_part / mirror_part / add_* قبل التفكير في إنهاء الجولة.
- لا تعيّن done = true إلا بعد التأكد من أن نتيجة Auto-Audit لا تقل عن 92/100 ولا توجد أي مشكلة critical. إذا لم يتحقق الشرطان، أعد done = false ونفّذ إصلاحات إضافية؛ إذا تعذر بلوغهما فلا تدّعِ اكتمال المجسم.
- لشخصيات الأنمي: استخدم add_anime_face_decal للوجه، وadd_curve_tube المدبّبة (flatRatio 0.4) لخصل الشعر، وmirror_part للأطراف المتناظرة.
- للبيوت: استخدم gable_roof و arch والنوافذ المضيئة emissive و add_metaball_sculpt للشجيرات.
- أجب بالعربية فقط في حقل critique.`;

  const userParts = [];
  if (referenceImage?.base64) {
    userParts.push({ text: 'الصورة المرجعية الأصلية التي يجب مطابقة المجسم لها:' });
    userParts.push({ inlineData: { mimeType: referenceImage.mimeType || 'image/jpeg', data: referenceImage.base64 } });
  }
  if (isRefinement) {
    userParts.push({ text: 'لقطات المجسم الحالي من 4 زوايا (أمام، 3/4، جانب، خلف):' });
    for (const shot of angleCaptures) userParts.push({ inlineData: { mimeType: shot.mimeType, data: shot.base64 } });
  }

  const promptLines = [
    `الجولة الحالية: ${roundNumber} من ${totalRounds} (${isRefinement ? 'مراجعة وتحسين بصري وهندسي' : 'بناء أولي متكامل'})`,
    `طلب المستخدم: ${userPrompt || analysis?.title || 'مجسم ثلاثي الأبعاد'}`
  ];
  if (analysis) {
    promptLines.push(`خطة التحليل: ${analysis.planSummary}`);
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
    userParts.push({ text: promptLines.join('\n') });
    const candidate = await callGenerateContent({
      apiKey,
      model,
      signal,
      payload: {
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [{ role: 'user', parts: userParts }],
        tools: [{ functionDeclarations: [SCULPT_FUNCTION_DECLARATION] }],
        toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['apply_sculpt_round'] } },
        generationConfig: { temperature: isRefinement ? 0.35 : 0.45 }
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
        done: Boolean(args.done),
        operations: Array.isArray(ops) ? ops : (ops?.operations || [])
      };
    }
    const txt = (candidate.content?.parts || []).map((p) => p.text || '').join('');
    const parsed = extractJsonSafely(txt);
    return {
      critique: parsed.critique || 'تم تطبيق الجولة.',
      done: Boolean(parsed.done),
      operations: Array.isArray(parsed.operations) ? parsed.operations : []
    };
  }

  promptLines.push(`\nأرجع JSON فقط بهذا الشكل بالضبط:
{
  "critique": "شرح عربي مختصر للتحسينات",
  "done": false,
  "operations": [ ... ]
}`);
  userParts.push({ text: promptLines.join('\n') });
  const candidate = await callGenerateContent({
    apiKey,
    model,
    signal,
    payload: {
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: userParts }],
      generationConfig: {
        temperature: isRefinement ? 0.35 : 0.45,
        responseMimeType: 'application/json'
      }
    }
  });
  const text = (candidate.content?.parts || []).map((p) => p.text || '').join('');
  const parsed = extractJsonSafely(text);
  return {
    critique: parsed.critique || (isRefinement ? 'تم تحسين المجسم.' : 'تم بناء المجسم الأولي.'),
    done: Boolean(parsed.done),
    operations: Array.isArray(parsed.operations) ? parsed.operations : []
  };
}
