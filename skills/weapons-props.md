---
id: weapons-props
name: الأسلحة والأغراض والإكسسوارات
category: prop
keywords: [sword, weapon, katana, shield, chair, table, lamp, bottle, سيف, سلاح, غرض, درع, كرسي, طاولة, فانوس]
---
# مهارة نحت الأسلحة والأغراض (Weapons & Props)

## قواعد الدقة والانسيابية
1. **النصل والأشكال المسطّحة الحادة (Blades / Shields / Wings)**:
   - استخدم `add_extrude` بمخطط نقاط 2D دقيق مع حواف مشطوفة للحصول على حافة حادة وجذابة.
   - للسيف: قسّم المجسم إلى `pommel` (`add_lathe`)، `grip` (`cylinder` أو لف شريط بـ `add_curve_tube`)، `guard` (`add_extrude` أو `rounded_box`)، و`blade` (`add_extrude`).
2. **الأجسام المتماثلة دورانياً (Potions / Lanterns / Vases / Cups)**:
   - استخدم `add_lathe` بنقاط `[radius, y]` متعددة لنحت انحناءات الزجاج والفخار بدقة سلسة.
3. **المقابض والأشرطة والكوابل**:
   - استخدم `add_curve_tube` لنحت الخطوط المنحنية بدل تجميع عدة أسطوانات متكسرة.
4. **التوازن والملامسة**:
   - تأكد أن الغرض واقف على `Y = 0` أو مثبت على حامل واضح (`stand`) دون ترك أجزاء طائرة.
   - استخدم `metal` للمعادن و`emissive` للنقوش أو الجواهر السحرية.
