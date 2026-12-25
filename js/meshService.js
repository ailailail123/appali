/**
 * طبقة محايدة لربط أي محرك خارجي لتحويل صور الأنمي إلى GLB عالي التفاصيل:
 * - Custom Proxy / Cloudflare Worker (موصى به لحماية المفاتيح وحل CORS)
 * - Meshy API / Tripo API / Hugging Face Gradio (قابلة للتوصيل عبر الإعدادات)
 */
export async function submitExternalImageTo3D({
  provider = 'custom_proxy',
  apiUrl = '',
  apiKey = '',
  imageBase64,
  mimeType = 'image/jpeg',
  prompt = '',
  onStatus = () => {},
  signal
}) {
  const cleanUrl = String(apiUrl || '').trim();
  if (!cleanUrl) {
    throw new Error(
      'لم يتم ضبط رابط خدمة Image-to-3D الخارجية في الإعدادات. يمكنك الآن استخدام وضع «النحت بحلقة Gemini» مجاناً، أو استيراد ملف GLB من جهازك.'
    );
  }

  onStatus('جاري إرسال الصورة إلى محرك Image-to-3D...');
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey.trim()}`;

  if (provider === 'custom_proxy' || provider === 'hf_gradio') {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ imageBase64, mimeType, prompt }),
      signal
    });
    if (!res.ok) {
      throw new Error(`فشل الاتصال بخدمة التحويل الخارجية (HTTP ${res.status}). تأكد من دعم CORS وصحة الرابط.`);
    }
    const data = await res.json();
    if (data.glbUrl) return data.glbUrl;
    if (data.statusUrl || data.taskId) {
      const pollUrl = data.statusUrl || `${cleanUrl.replace(/\/$/, '')}/status/${encodeURIComponent(data.taskId)}`;
      return pollUntilReady({ pollUrl, headers, onStatus, signal });
    }
    throw new Error('لم تُعد الخدمة الخارجية رابط glbUrl أو taskId صالح.');
  }

  throw new Error(
    `الربط المباشر بـ ${provider} من المتصفح غالباً ما يواجه حظر CORS ويعرّض مفتاحك للسرقة. أنشئ وسيطاً خفيفاً (مثل Cloudflare Worker) وضعه في وضع Custom Proxy داخل الإعدادات.`
  );
}

async function pollUntilReady({ pollUrl, headers, onStatus, signal, maxAttempts = 40 }) {
  for (let i = 1; i <= maxAttempts; i++) {
    if (signal?.aborted) throw new Error('تم إلغاء الطلب.');
    onStatus(`قيد إنشاء المجسم الثلاثي الأبعاد... (${i}/${maxAttempts})`);
    await new Promise((resolve) => setTimeout(resolve, 4000));
    const res = await fetch(pollUrl, { headers, signal });
    if (!res.ok) throw new Error(`تعذر متابعة حالة المهمة (HTTP ${res.status}).`);
    const data = await res.json();
    if (data.status === 'succeeded' || data.status === 'SUCCEEDED' || data.glbUrl) {
      if (data.glbUrl) return data.glbUrl;
      throw new Error('اكتملت المهمة لكن بدون رابط GLB.');
    }
    if (data.status === 'failed' || data.status === 'FAILED') {
      throw new Error(data.error || 'فشل محرك 3D في إنشاء المجسم.');
    }
  }
  throw new Error('انتهت مهلة الانتظار للمجسم الخارجي.');
}
