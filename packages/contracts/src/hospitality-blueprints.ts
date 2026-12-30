/** Draft implementation plans. Steps can be adapted to the actual scope of a brief. */
export const HOSPITALITY_BLUEPRINTS = {
  website: {
    name: ['Hotel website', 'موقع الفندق'],
    steps: [
      ['Discovery', 'الاكتشاف', 'Agree on audience, scope and content owners.', 'اتفق على الجمهور والنطاق ومسؤولي المحتوى.'],
      ['Design', 'التصميم', 'Review responsive designs in both languages.', 'راجع التصميم المتجاوب باللغتين.'],
      ['Development', 'التطوير', 'Verify room pages and enquiry flows against scope.', 'تحقق من صفحات الغرف ومسار الاستفسار وفق النطاق.'],
      ['Content', 'المحتوى', 'Obtain approved text, images and translations.', 'احصل على النصوص والصور والترجمات المعتمدة.'],
      ['SEO', 'تهيئة البحث', 'Review page titles, metadata and indexing needs.', 'راجع عناوين الصفحات والبيانات الوصفية ومتطلبات الفهرسة.'],
      ['Testing', 'الاختبار', 'Record acceptance results on desktop and mobile.', 'سجل نتائج القبول على الكمبيوتر والموبايل.'],
      ['Deployment', 'النشر', 'Confirm the launch checklist and handover.', 'أكد قائمة النشر والتسليم.'],
      ['Training', 'التدريب', 'Share editing instructions with the client.', 'شارك تعليمات التحرير مع العميل.'],
    ],
  },
  pms: {
    name: ['PMS integration', 'تكامل نظام إدارة الفندق'],
    steps: [
      ['Requirements validation', 'مراجعة المتطلبات', 'Agree on systems, scope and acceptance with the operator.', 'اتفق مع المشغّل على الأنظمة والنطاق والقبول.'],
      ['Configuration', 'الإعداد', 'Review the agreed system configuration.', 'راجع إعدادات النظام المتفق عليها.'],
      ['Rooms and rates', 'الغرف والأسعار', 'Validate room types and rate mappings.', 'تحقق من أنواع الغرف وربط الأسعار.'],
      ['User setup', 'إعداد المستخدمين', 'Confirm operational roles with the client.', 'أكد الأدوار التشغيلية مع العميل.'],
      ['Data migration', 'نقل البيانات', 'Reconcile the agreed sample and migration results.', 'طابق العينة المتفق عليها ونتائج النقل.'],
      ['Integration', 'التكامل', 'Verify agreed interfaces with the provider.', 'تحقق من الواجهات المتفق عليها مع المزود.'],
      ['Acceptance testing', 'اختبار القبول', 'Record client acceptance against the agreed scenarios.', 'سجل قبول العميل وفق السيناريوهات المتفق عليها.'],
      ['Training and go-live', 'التدريب والتشغيل', 'Confirm training and the operational handover.', 'أكد التدريب والتسليم للتشغيل.'],
    ],
  },
  erp: {
    name: ['Hospitality ERP integration', 'تكامل تخطيط موارد الضيافة'],
    steps: [
      ['Finance discovery', 'اكتشاف المتطلبات المالية', 'Agree on finance scope and owners.', 'اتفق على النطاق المالي والمسؤولين.'],
      ['Inventory setup', 'إعداد المخزون', 'Validate item and inventory mappings.', 'تحقق من ربط الأصناف والمخزون.'],
      ['Procurement setup', 'إعداد المشتريات', 'Review purchasing and supplier workflows.', 'راجع مسارات الشراء والموردين.'],
      ['POS integration', 'تكامل نقاط البيع', 'Verify outlet and room-charge interfaces where applicable.', 'تحقق من ربط المنافذ وتحميل الغرف عند انطباقه.'],
      ['Department configuration', 'إعداد الأقسام', 'Confirm agreed department settings.', 'أكد إعدادات الأقسام المتفق عليها.'],
      ['Financial validation', 'المراجعة المالية', 'Reconcile agreed test transactions.', 'طابق معاملات الاختبار المتفق عليها.'],
      ['Training', 'التدريب', 'Record training and handover responsibilities.', 'سجل التدريب ومسؤوليات التسليم.'],
      ['Operational acceptance', 'القبول التشغيلي', 'Record client acceptance and outstanding work.', 'سجل قبول العميل والأعمال المتبقية.'],
    ],
  },
} as const;
export type HospitalityBlueprintKey = keyof typeof HOSPITALITY_BLUEPRINTS;
export const isHospitalityBlueprintKey = (key: string): key is HospitalityBlueprintKey =>
  Object.prototype.hasOwnProperty.call(HOSPITALITY_BLUEPRINTS, key);
