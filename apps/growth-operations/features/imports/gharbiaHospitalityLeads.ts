/**
 * Gharbia (الغربية) hospitality lead dataset — first pass, Tanta.
 * Unit = 12 administrative units approved 11/11/2026 (8 markaz + 4 city districts).
 * Rules identical to the Cairo file: a row needs a named establishment with a live page,
 * a phone and a rating; a private unit with no named operator is not a row; a zero is
 * only earned by a search of that type in that unit, dated, with the routes named.
 * Columns (0-13): name, unit, type, rooms, phone, mobile/whatsapp, address, site status,
 * OTA/platforms, rating, review count, notes, email, source.
 */
export const GHARBIA_HOSPITALITY_LEADS_TSV = `الاسم\tالمنطقة/الحي\tالنوع\tعدد الغرف\tالتليفون\tالموبايل/واتساب\tالعنوان\tحالة الموقع\tOTA/المنصات\tالتقييم\tعدد المراجعات\tملاحظات\tإيميل\tالمصدر
Royal Hotel Tanta (فندق رويال طنطا)\tحي ثان طنطا\tفندق\t—\t+20 40 3412574\t—\tشارع النحاس، تقاطع البطراويشي، أمام مطعم الجعان، طنطا 31511\tشغال\tBooking + موقع رسمي\t8.0\t816\tBooking 8.0 من 816 · Google 4.0 من 391 · موقع رسمي royalhoteltanta.com · في قلب المدينة فوق كافيه بوخارس · مفيش شكوى مكتوبة محررة (31/12/2026)\t—\tBooking + Google + الموقع الرسمي — 31/12/2026
Panorama Hotel Tanta (فندق بانوراما الدلتا)\tحي ثان طنطا\tفندق\t—\t040 3420988\t—\t16 شارع النحاس، قريب من المعهد الديني، طنطا\tشغال\ttrip.com + Expedia\t7.7\t46\t3 نجوم · Expedia 6.8 · trip.com 7.7 من 46 · قاعات أفراح بانوراما الدلتا في نفس المبنى (خط القاعات) · مفيش شكوى مكتوبة محررة (31/12/2026)\t—\ttrip.com + Expedia + YellowPages — 31/12/2026
Green House Hotel (فندق جرين هاوس)\tحي ثان طنطا\tفندق\t36\t+20 40 3330761\t—\tامتداد شارع البورصة، طنطا قسم 2\tشغال\tدليل فقط\t—\t—\t3 نجوم، 36 غرفة مجهزة (أطلس B2B) · فندق ومطعم وكافيه وقاعات أفراح ومؤتمرات · مفيش صفحة OTA ولا تقييم منشور — الفحص 31/12/2026\t—\tأطلس B2B + hotels1000 + vymaps — 31/12/2026
Arafa Hotel (فندق عرفة الجديد)\tحي أول طنطا\tفندق\t—\t+20 40 3336954\t—\tميدان المحطة، بجوار محطة قطار طنطا، الغربية\tشغال\tBooking + Tripadvisor\t2.7\t24\tTripadvisor 2.7 من 24 («#1 of 1 B&B/Inns in Tanta») · صفحة Booking موجودة (fndq-rfh-lhdyd) بدون تقييم ظاهر · قاعة البرنسيسة للمناسبات في نفس الفندق · العنوان على Booking: seka hadid street 6623132 (31/12/2026)\t—\tBooking + Tripadvisor + Wikivoyage — 31/12/2026
Delta City Hotel (فندق دلتا سيتي مول)\tحي أول طنطا\tفندق\t—\t040 3421500\t—\t42 شارع الجيش، متفرع من شارع النحاس، بجوار مبنى محافظة الغربية، طنطا\tشغال\tدليل فقط\t—\t—\tمول تجاري فيه فندق 5 نجوم وقاعات مؤتمرات وأفراح ومطاعم (أطلس B2B) · مفيش صفحة OTA ولا تقييم منشور — الفحص 31/12/2026\t—\tأطلس B2B + YellowPages + 140online — 31/12/2026
High Way Hotel\tمركز طنطا\tفندق\t—\t+20 102 096 9944\t—\tطريق القاهرة الإسكندرية الزراعي، نافية، طنطا 31111\tشغال\tBooking + HotelsCombined\t4.8\t59\t2 نجوم · 4.8 من 59 على HotelsCombined · صفحة Booking موجودة (high-way) · على الطريق الزراعي خارج كتلة المدينة (31/12/2026)\t—\tBooking + HotelsCombined + near-place — 31/12/2026
Rural Guest House (فندق البيت الريفي)\tمركز طنطا\tجيست هاوس\t—\t—\t—\tشارع محمد بسيوني، سبيرباي 6، طنطا 31733\tشغال\tBooking + bedandbreakfast.eu\t8.6\t56\t8.6 من 56 على HotelsCombined · ضيافة ريفية في سبيرباي (قرية في مركز طنطا) · مفيش رقم منشور — الفحص 31/12/2026 · مفيش شكوى مكتوبة محررة\t—\tHotelsCombined + bedandbreakfast.eu + wanderboat — 31/12/2026`;

export const GHARBIA_UNIT_COVERAGE_TSV = `الوحدة\tالنوع الإداري\tعدد الصفوف\tحالة التغطية
حي أول طنطا\tحي\t2\tصفوف: 2 — فندق: 2 صف (Arafa، Delta City) · ريزورت: مفتوح · هوستل: مفتوح · جيست هاوس: مفتوح · شقق فندقية: مفتوح · شقق مفروشة: مفتوح
حي ثان طنطا\tحي\t3\tصفوف: 3 — فندق: 3 صف (Royal، Panorama، Green House) · ريزورت: مفتوح · هوستل: مفتوح · جيست هاوس: مفتوح · شقق فندقية: مفتوح · شقق مفروشة: مفتوح
مركز طنطا\tمركز\t2\tصفوف: 2 — فندق: 1 صف (High Way) · جيست هاوس: 1 صف (Rural Guest House) · ريزورت: مفتوح · هوستل: مفتوح · شقق فندقية: مفتوح · شقق مفروشة: مفتوح`;

export const GHARBIA_UNRESOLVED_TSV = `الاسم\tالوحدة\tالنوع المرشح\tسبب عدم الحسم\tالتاريخ
Kempinski Tanta (قاعة كمبنسكي)\tمركز طنطا\tقاعة أفراح\tمش فندق — قاعة أفراح على الطريق الزراعي، 4.0 من 108 على Google، تابعة لخط القاعات\t31/12/2026
Aqua Tanta Group طنطا Families Only\tحي ثان طنطا\tشقق فندقية\tشقة على Booking بإسم «Aqua Tanta Group» — محتاج تأكيد إنها مشغّل مسمى ولا مضيف خاص\t31/12/2026
El Ganbeya\tحي أول طنطا\tفندق/بنسيون\tصفحة Booking موجودة قرب محطة القطار، بس مفيش تقييم ولا رقم ظاهر — محتاج فحص\t31/12/2026
Tanta Gardens Mini\tمركز طنطا\tهوستل\tمدرج على Hostelz — محتاج تأكيد وجود صفحة حجز وتقييم\t31/12/2026`;
