/**
 * محرك الفحص الهندسي التلقائي (Auto-Audit Engine) المستوحى من أنظمة QA ثلاثية الأبعاد.
 * يقيس التصادمات البسيطة، الأجزاء الطائرة، التناظر L/R، الأبعاد، وعدد المثلثات قبل كل جولة مراجعة.
 */
import * as THREE from '../vendor/three/build/three.module.js';

const GROUND_EPS = 0.09;
const CONTACT_EPS = 0.14;

function expandBox(box, margin) {
  return box.clone().expandByScalar(margin);
}

export function auditScene(rootGroup) {
  const issues = [];
  const parts = [];

  if (!rootGroup) {
    return {
      score: 0,
      partCount: 0,
      triangleCount: 0,
      bounds: { width: 0, height: 0, depth: 0, minY: 0, maxY: 0 },
      parts: [],
      issues: [{ severity: 'critical', code: 'NO_SCENE', message: 'المشهد فارغ حالياً.' }],
      summaryText: 'المشهد فارغ ولا يحتوي أجزاء.'
    };
  }

  rootGroup.updateMatrixWorld(true);
  let totalTriangles = 0;

  for (const child of rootGroup.children) {
    if (!child || child.userData?.isOutline || child.userData?.ignoreAudit) continue;
    if (!child.visible) continue;

    const box = new THREE.Box3().setFromObject(child);
    if (box.isEmpty()) continue;

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    let tris = 0;
    child.traverse((obj) => {
      if (obj.isMesh && !obj.userData?.isOutline && obj.geometry) {
        const idx = obj.geometry.getIndex();
        const pos = obj.geometry.getAttribute('position');
        if (idx) tris += Math.floor(idx.count / 3);
        else if (pos) tris += Math.floor(pos.count / 3);
      }
    });
    totalTriangles += tris;

    parts.push({
      id: child.name || child.uuid.slice(0, 6),
      op: child.userData?.sculptOp || 'mesh',
      box,
      size,
      center,
      triangles: tris,
      color: child.userData?.color || '#cccccc'
    });
  }

  if (parts.length === 0) {
    return {
      score: 0,
      partCount: 0,
      triangleCount: 0,
      bounds: { width: 0, height: 0, depth: 0, minY: 0, maxY: 0 },
      parts: [],
      issues: [{ severity: 'critical', code: 'EMPTY_PARTS', message: 'لا توجد مجسمات ظاهرة في المشهد.' }],
      summaryText: 'المشهد لا يحتوي مجسمات ظاهرة.'
    };
  }

  const totalBox = new THREE.Box3();
  for (const p of parts) totalBox.union(p.box);
  const totalSize = new THREE.Vector3();
  totalBox.getSize(totalSize);

  let score = 100;
  if (totalBox.min.y > GROUND_EPS) {
    score -= 14;
    issues.push({
      severity: 'critical',
      code: 'SCENE_FLOATING',
      message: `المجسم بأكمله مرتفع عن الأرض بمقدار ${totalBox.min.y.toFixed(2)} وحدة (يجب أن يلامس Y = 0).`
    });
  } else if (totalBox.min.y < -0.18) {
    score -= 8;
    issues.push({
      severity: 'warning',
      code: 'SCENE_SUNKEN',
      message: `جزء من المجسم غاطس تحت الأرض (${totalBox.min.y.toFixed(2)}).`
    });
  }

  const groundedIndices = new Set();
  parts.forEach((p, idx) => {
    if (p.box.min.y <= GROUND_EPS + 0.05) groundedIndices.add(idx);
  });

  if (groundedIndices.size === 0 && parts.length > 0) {
    let lowestIdx = 0;
    for (let i = 1; i < parts.length; i++) {
      if (parts[i].box.min.y < parts[lowestIdx].box.min.y) lowestIdx = i;
    }
    groundedIndices.add(lowestIdx);
  }

  const queue = [...groundedIndices];
  while (queue.length > 0) {
    const cur = queue.shift();
    const curExpanded = expandBox(parts[cur].box, CONTACT_EPS);
    for (let j = 0; j < parts.length; j++) {
      if (groundedIndices.has(j)) continue;
      if (curExpanded.intersectsBox(parts[j].box)) {
        groundedIndices.add(j);
        queue.push(j);
      }
    }
  }

  const floatingParts = parts.filter((_, idx) => !groundedIndices.has(idx));
  if (floatingParts.length > 0) {
    const penalty = Math.min(28, floatingParts.length * 7);
    score -= penalty;
    const names = floatingParts.slice(0, 5).map((p) => p.id).join('، ');
    issues.push({
      severity: 'critical',
      code: 'FLOATING_PARTS',
      parts: floatingParts.map((p) => p.id),
      message: `تم رصد ${floatingParts.length} جزء طائر غير متصل بالمجسم: ${names}${floatingParts.length > 5 ? '...' : ''}`
    });
  }

  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i];
      const b = parts[j];
      const intersection = a.box.clone().intersect(b.box);
      if (intersection.isEmpty()) continue;
      const overlapSize = new THREE.Vector3();
      intersection.getSize(overlapSize);
      const overlapVolume = overlapSize.x * overlapSize.y * overlapSize.z;
      const volume = (box) => {
        const size = new THREE.Vector3();
        box.getSize(size);
        return size.x * size.y * size.z;
      };
      const aVolume = volume(a.box);
      const bVolume = volume(b.box);
      if (aVolume <= 1e-8 || bVolume <= 1e-8) continue;
      const overlapRatio = Math.min(overlapVolume / aVolume, overlapVolume / bVolume);
      if (overlapRatio < 0.72) continue;
      score -= 4;
      issues.push({
        severity: 'warning',
        code: 'PART_OVERLAP',
        parts: [a.id, b.id],
        message: `تداخل أو غوص واضح بين "${a.id}" و"${b.id}" (تداخل يقارب ${Math.round(overlapRatio * 100)}% من حجم كل جزء).`
      });
    }
  }

  if (parts.length < 25) {
    score -= 8;
    issues.push({
      severity: 'warning',
      code: 'LOW_DETAIL',
      message: `مستوى التفاصيل منخفض: يحتوي المجسم على ${parts.length} جزءاً فقط (الموصى به 25 جزءاً على الأقل للمجسم الرئيسي).`
    });
  }

  const byId = new Map(parts.map((p) => [p.id, p]));
  const checkedPairs = new Set();
  for (const p of parts) {
    if (p.id.endsWith('_L') || p.id.endsWith('_R')) {
      const suffix = p.id.endsWith('_L') ? '_L' : '_R';
      const twinId = p.id.slice(0, -2) + (suffix === '_L' ? '_R' : '_L');
      const pairKey = [p.id, twinId].sort().join('|');
      if (checkedPairs.has(pairKey)) continue;
      checkedPairs.add(pairKey);
      const twin = byId.get(twinId);
      if (!twin) {
        score -= 5;
        issues.push({
          severity: 'warning',
          code: 'MISSING_MIRROR',
          partId: p.id,
          message: `الجزء "${p.id}" بدون نظيره المتناظر "${twinId}".`
        });
      } else {
        const yDiff = Math.abs(p.center.y - twin.center.y);
        const xMirrorDiff = Math.abs(p.center.x + twin.center.x);
        if (yDiff > 0.015 || xMirrorDiff > 0.015) {
          score -= 4;
          issues.push({
            severity: 'warning',
            code: 'ASYMMETRIC_PAIR',
            partId: p.id,
            message: `عدم توازن بين "${p.id}" و"${twinId}" (فرق الارتفاع: ${yDiff.toFixed(2)}، فرق المحور X: ${xMirrorDiff.toFixed(2)}).`
          });
        }
      }
    }
  }

  for (const p of parts) {
    const maxDim = Math.max(p.size.x, p.size.y, p.size.z);
    if (maxDim < 0.015) {
      score -= 3;
      issues.push({
        severity: 'info',
        code: 'TINY_PART',
        partId: p.id,
        message: `الجزء "${p.id}" صغير جداً وقد لا يظهر بوضوح (${maxDim.toFixed(3)}).`
      });
    } else if (maxDim > 18) {
      score -= 6;
      issues.push({
        severity: 'warning',
        code: 'HUGE_PART',
        partId: p.id,
        message: `الجزء "${p.id}" ضخم خارج النطاق المعتاد (${maxDim.toFixed(1)} وحدة).`
      });
    }
  }

  if (totalTriangles > 120000) {
    score -= 4;
    issues.push({
      severity: 'info',
      code: 'HIGH_POLY',
      message: `عدد المثلثات مرتفع نسبياً (${totalTriangles.toLocaleString('en-US')}) وقد يكون ثقيلاً على المتصفح.`
    });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const rank = { critical: 0, warning: 1, info: 2 };
  issues.sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3));

  const compactParts = parts.map((p) => ({
    id: p.id,
    op: p.op,
    center: [round2(p.center.x), round2(p.center.y), round2(p.center.z)],
    size: [round2(p.size.x), round2(p.size.y), round2(p.size.z)],
    color: p.color,
    triangles: p.triangles
  }));

  const summaryLines = [
    `النتيجة الهندسية: ${score}/100 | الأجزاء: ${parts.length} | المثلثات: ${totalTriangles}`,
    `الأبعاد الكلية: عرض ${totalSize.x.toFixed(2)} × ارتفاع ${totalSize.y.toFixed(2)} × عمق ${totalSize.z.toFixed(2)} (minY=${totalBox.min.y.toFixed(2)})`
  ];
  if (issues.length === 0) {
    summaryLines.push('لا توجد عيوب هندسية واضحة. ركّز على مطابقة التفاصيل والألوان للصورة الأصلية.');
  } else {
    summaryLines.push('أهم المشاكل المرصودة حسب الأولوية مع إصلاح هندسي مقترح:');
    for (const iss of issues.slice(0, 10)) {
      const fixes = {
        SCENE_FLOATING: 'حرّك المجسم رأسياً حتى يصبح أدنى سطح عند Y = 0.',
        SCENE_SUNKEN: 'ارفع الأجزاء السفلية حتى تلامس الأرض دون اختراقها.',
        FLOATING_PARTS: 'حرّك هذه الأجزاء لتتصل هندسياً بالجزء الأم أو ببقية المجسم.',
        MISSING_MIRROR: 'أنشئ النظير عبر mirror_part مع محاذاة دقيقة حول X = 0.',
        ASYMMETRIC_PAIR: 'طابق ارتفاع الجزأين واجعل موضعي X متعاكسين حول محور التناظر.',
        PART_OVERLAP: 'افصل الجزأين أو قلّصهما حتى يلامس أحدهما الآخر دون تداخل عميق.',
        LOW_DETAIL: 'أضف أجزاء منفصلة للملامح والملابس والإكسسوارات والتفاصيل الدقيقة.',
        TINY_PART: 'كبّر الجزء قليلاً أو ادمجه بتفصيل مجاور ليظل ظاهراً.',
        HUGE_PART: 'قلّص الجزء وأعد ضبط نسبه بالنسبة إلى بقية المجسم.',
        HIGH_POLY: 'بسّط الهندسة عالية الكثافة مع الحفاظ على silhouette والتفاصيل الظاهرة.'
      };
      summaryLines.push(`- [${iss.severity}] ${iss.message} | الإصلاح المقترح: ${fixes[iss.code] || 'عدّل موضع الجزء وحجمه ليتوافق مع بقية المجسم والمرجع.'}`);
    }
  }

  return {
    score,
    partCount: parts.length,
    triangleCount: totalTriangles,
    bounds: {
      width: round2(totalSize.x),
      height: round2(totalSize.y),
      depth: round2(totalSize.z),
      minY: round2(totalBox.min.y),
      maxY: round2(totalBox.max.y)
    },
    parts: compactParts,
    issues,
    summaryText: summaryLines.join('\n')
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
