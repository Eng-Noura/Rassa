// The Arabic of assistant-data.ts: the same topics, with the questions in the same order. Button names stay as on screen.
export const AR: Record<string, { label: string; questions: [question: string, answer: string][] }> = {
  "Getting started": { label: "البداية", questions: [
    ["Rassa بيشتغل إزاي؟", "1. اعمل مشروع أو اختار واحد.\n2. Take-off: ابني الـ Part List.\n3. Nesting: رص الألواح على الشيتات (2D) أو قص القضبان والمواسير (1D).\n4. Pricing: التسعير وعرض السعر."],
    ["أبدأ مشروع إزاي؟", "لو مفيش مشروع مفتوح، دوس New project أو اختار من القائمة. الـ Part List بيتبع المشروع ده."],
  ] },
  "Adding parts": { label: "إضافة القطع", questions: [
    ["إيه طرق إضافة القطع؟", "1. Add Part: قطعة قطعة.\n2. Import > DXF files: ألواح من الرسومات.\n3. Import > Part List (Excel or CSV): قطع كتير مرة واحدة."],
    ["إيه خطوات Add Part؟", "1. في الـ Part List دوس Add Part.\n2. اختار شكل من Shape Library، أو استخدم Manual Drawing.\n3. دخل الخامة والتخانة والمقاسات والكمية.\n4. دوس Add to Part List."],
    ["إيه خطوات استيراد DXF؟", "1. دوس Import > DXF files (plates).\n2. ارمي ملفات .dxf وراجع وحدات الرسم.\n3. راجع التخانة والخامة والكمية.\n4. أكد. قطع الـ DXF بتكون ألواح."],
    ["إيه خطوات قالب Excel؟", "1. Import > Download Part List template (Excel).\n2. املأ على الأقل Description و Shape / Type و Qty / set.\n3. Import > Part List (Excel or CSV).\n4. راجع المعاينة، شيل الصفوف الغلط، وبعدين استورد."],
  ] },
  "Pipes and branches": { label: "المواسير والفروع", questions: [
    ["أضيف ماسورة إزاي؟", "1. Add Part > Pipes.\n2. اختار المقاس وبعدين تخانة الجدار.\n3. دخل الطول والكمية وضيفها."],
    ["أضيف فرع إزاي؟", "1. Add Part > Branches.\n2. اختار T-Branch أو Angled أو Offset.\n3. دخل القطرين والتخانتين والزاوية والطول.\n4. راجع الموديل 3D وبعدين Add to Part List."],
    ["ليه الفرع بيترفض؟", "اقرا الرسالة اللي جنب الروبوت. غالباً الفرع أكبر من الماسورة الرئيسية، أو الـ offset عدى جنبها، أو الزاوية برا 15° لـ 90°، أو الفتحة خارجة من الماسورة الرئيسية."],
  ] },
  "2D nesting": { label: "رص الألواح 2D", questions: [
    ["أرص الألواح إزاي؟", "1. افتح 2D Nesting.\n2. دوس Import plates from Part List (أو Import parts للملفات).\n3. حدد مقاسات الشيتات والإعدادات.\n4. دوس Optimize nest.\n5. Save nest."],
    ["الإعدادات فين؟", "افتح Sheet & settings: طول وعرض اللوح، edge margin، part spacing، grid cell، rotation، optimize time، auto-pair triangles، common cut line. بتتطبق أول ما تدوس Optimize nest تاني."],
    ["ينفع أرص بإيدي؟", "أيوه. في Manual nesting اسحب قطعة من القائمة على اللوح. دوس M للقياس، وحدد Edge margin و Gap للرص اليدوي."],
    ["أصدّر النتيجة إزاي؟", "استخدم Export > Export DXF. وممكن Register remnants للفضلات، أو Send to Materials للشيتات المطلوبة."],
  ] },
  "Segmenting": { label: "تقسيم القطع", questions: [
    ["إمتى أقسم القطعة؟", "لما اللوح يكون أكبر من الشيتات عندك، قسمه لأجزاء تتلحم."],
    ["إيه خطوات التقسيم؟", "1. في 2D Nesting افتح قائمة القطعة.\n2. اختار Segment part.\n3. حدد الأجزاء والشيتات وإعدادات اللحام.\n4. راجع النتيجة وبعدين Apply Segments."],
    ["أعدل أو أصدّر الأجزاء إزاي؟", "افتح قائمة القطعة واختار Edit segmentation. الغي التقسيم قبل ما تكرر القطعة أو تغير مقاسها. Export segments (DXF + report) بينزل الملفات."],
  ] },
  "1D nesting": { label: "قص القضبان 1D", questions: [
    ["أقص القضبان والمواسير إزاي؟", "1. ضيف القضبان أو المواسير أو القطاعات في الـ Part List.\n2. افتح 1D Nesting.\n3. حدد أطوال الخام، وبعدين دوس Optimize cutting."],
  ] },
  "Part List tools": { label: "أدوات الـ Part List", questions: [
    ["ألاقي قطعة إزاي؟", "استخدم مربع البحث (الوصف أو الخامة أو رقم الموضع)، أو Filters، أو التبويبات: Plates و Profiles & Bars و Accessories. و Column settings بيختار الأعمدة."],
    ["أتراجع أو أسترجع قطعة ممسوحة إزاي؟", "دوس سهم التراجع (Ctrl+Z) أو الإعادة (Ctrl+Y). القطع الممسوحة في Trash. و Activity بيوريك مين غير إيه."],
    ["أعدل قطعة إزاي؟", "دوس القلم في صف القطعة، غير القيم واحفظ. القائمة اللي جنبه فيها أوامر تانية."],
    ["أصدّر الـ Part List إزاي؟", "دوس Export فوق الـ Part List واختار الصيغة."],
  ] },
  "1D settings": { label: "إعدادات 1D", questions: [
    ["إيه إعدادات القص 1D؟", "أطوال الخام لكل قطاع وخامة، و Gripping، و Left trim cut، وأقل فرق في الطول بين القطع، وأقل طول يتحفظ كفضلة تتستخدم تاني، وحدود عدد القطع أو الأطوال المختلفة في التوزيعة الواحدة."],
    ["أضيف طول خام تاني إزاي؟", "في 1D Nesting استخدم Add another stock length for this profile + material، وبعدين دوس Optimize cutting تاني."],
  ] },
  "Pricing": { label: "التسعير", questions: [
    ["أسعّر مشروع إزاي؟", "1. افتح تبويب Pricing (بيظهر للي مسموح له يشوف الأسعار).\n2. راجع تكاليف الخامة والتصنيع والمشروع.\n3. حدد الهالك والربح والخصم والشروط.\n4. Calculate وبعدين Save Draft."],
    ["أعمل عرض سعر إزاي؟", "اعتمد ورقة التسعير، وبعدين افتح Quotation preview. الورقة المعتمدة لازم تتفتح تاني قبل ما تتعدل."],
  ] },
  "Sharing projects": { label: "مشاركة المشاريع", questions: [
    ["أبعت مشروع لزميلي إزاي؟", "في Projects دوس Send to user ودخل إيميله على Rassa. المشروع هيروح الـ Inbox بتاعه بحالته دلوقتي، ولما يقبله يبقى نسخته هو."],
    ["المشروع اللي اتبعتلي فين؟", "في Projects افتح Inbox. دوس Accept أو Reject. المرفوض بيفضل في تبويب Rejected وممكن يتقبل بعدين."],
    ["أصدّر أو أستورد ملف مشروع إزاي؟", "دوس زرار التنزيل على المشروع هتاخد ملف .rassa. و Import Project بيقراه في نفس Rassa ده. التسعير والمحذوفات مش بيتنقلوا."],
  ] },
  "Subscription": { label: "الاشتراك", questions: [
    ["إيه اللي بيحصل لما المحاولات المجانية تخلص؟", "Optimize هيقف وتظهر رسالة. اشترك من صفحة Subscription عشان تكمل."],
    ["أستخدم كوبون الخصم إزاي؟", "افتح Subscription، دخل كود الكوبون ودوس Apply قبل ما تبعت طلب الدفع."],
  ] },
};
