import { HOSPITALITY_PROPERTY_TYPES, type HospitalityDiscovery, type HospitalityPropertyType } from '@aqar/contracts/business-profile';
import { FormField, Input, Select, Textarea } from '@aqar/ui/primitives';

const names: Record<keyof HospitalityDiscovery, [string, string]> = {
  propertyType: ['Property type', 'نوع المنشأة'],
  rooms: ['Rooms', 'الغرف'], properties: ['Properties', 'المنشآت'],
  outlets: ['Food and beverage outlets', 'منافذ الطعام والشراب'], employees: ['Employees', 'الموظفون'],
  operatingModel: ['Operating and ownership model', 'نموذج التشغيل والملكية'],
  seasonality: ['Seasonality', 'الموسمية'], currentSystems: ['Current systems and integrations', 'الأنظمة والتكاملات الحالية'],
  operationalProblems: ['Reported operational problems', 'مشكلات التشغيل المذكورة'],
  decisionMaker: ['Purchasing decision maker', 'صاحب قرار الشراء'],
  constraints: ['Implementation constraints', 'قيود التنفيذ'],
};
const propertyNames: Record<HospitalityPropertyType, [string, string]> = {
  guest_house: ['Guest house', 'بيت ضيافة'], hostel: ['Hostel', 'هوستل'],
  boutique_hotel: ['Boutique hotel', 'فندق بوتيك'], independent_hotel: ['Independent hotel', 'فندق مستقل'],
  business_hotel: ['Business hotel', 'فندق أعمال'], beach_hotel: ['Beach hotel', 'فندق شاطئي'],
  eco_lodge: ['Eco lodge', 'نزل بيئي'], serviced_apartments: ['Serviced apartments', 'شقق فندقية'],
  resort: ['Resort', 'منتجع'], luxury_resort: ['Luxury resort', 'منتجع فاخر'],
  hotel_chain: ['Hotel chain', 'سلسلة فنادق'], management_group: ['Management group', 'مجموعة إدارة فنادق'],
  other: ['Other', 'أخرى'],
};
const counts = ['rooms', 'properties', 'outlets', 'employees'] as const;
const notes = ['operatingModel', 'seasonality', 'currentSystems', 'operationalProblems', 'decisionMaker', 'constraints'] as const;

/** Observations remain separate from the profile's reviewed functionality and system links. */
export function HospitalityDiscoveryFields({ value, arabic, onChange }: {
  value: HospitalityDiscovery;
  arabic: boolean;
  onChange?: (value: HospitalityDiscovery) => void;
}) {
  const label = (pair: [string, string]) => pair[arabic ? 1 : 0];
  const recorded = Object.values(value).filter(v => v !== null && v !== '').length;
  const total = Object.keys(names).length;
  if (!onChange) {
    return <section className="space-y-[var(--space-2)]">
      <h3>{arabic ? 'اكتشاف الضيافة' : 'Hospitality discovery'}</h3>
      <dl className="crm-grid-2">{(Object.keys(names) as (keyof HospitalityDiscovery)[]).map(key => {
        const field = value[key];
        if (field === null || field === '') return null;
        const display = key === 'propertyType' && value.propertyType ? label(propertyNames[value.propertyType]) : String(field);
        return <div key={key}><dt className="text-xs text-[var(--muted-foreground)]">{label(names[key])}</dt><dd>{display}</dd></div>;
      })}</dl>
    </section>;
  }
  return <section className="space-y-[var(--space-2)]">
    <h3>{arabic ? 'اكتشاف الضيافة' : 'Hospitality discovery'}</h3>
    <p className="text-xs text-[var(--muted-foreground)]">{arabic
      ? `تم تسجيل ${recorded} من ${total} حقول. يمكن حفظ ملف غير مكتمل.`
      : `${recorded} of ${total} fields recorded. Partial profiles can be saved.`}</p>
    <div className="crm-grid-2">
      <FormField label={label(names.propertyType)}>
        <Select value={value.propertyType} onChange={e => onChange({ ...value, propertyType: e.target.value as HospitalityDiscovery['propertyType'] })}>
          <option value="">{arabic ? 'غير محدد' : 'Unspecified'}</option>
          {HOSPITALITY_PROPERTY_TYPES.map(type => <option key={type} value={type}>{label(propertyNames[type])}</option>)}
        </Select>
      </FormField>
      {counts.map(key => <FormField key={key} label={label(names[key])}>
        <Input type="number" min={0} max={1_000_000} step={1} value={value[key] ?? ''}
          onChange={e => onChange({ ...value, [key]: e.target.value === '' ? null : Number(e.target.value) })} />
      </FormField>)}
      {notes.map(key => <FormField key={key} label={label(names[key])}>
        <Textarea value={value[key]} maxLength={500} onChange={e => onChange({ ...value, [key]: e.target.value })} />
      </FormField>)}
    </div>
  </section>;
}
