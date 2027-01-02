export const supplierFields = [
  { key: 'name', label: 'name', max: 255, required: true, large: false },
  { key: 'phone', label: 'telephone', max: 30, required: false, large: false },
  { key: 'email', label: 'email', max: 180, required: false, large: false },
  { key: 'address', label: 'workspaceSupplierAddress', max: 255, required: false, large: false },
  { key: 'contactFirstName', label: 'workspaceSupplierContactFirstName', max: 100, required: false, large: false },
  { key: 'contactLastName', label: 'workspaceSupplierContactLastName', max: 100, required: false, large: false },
  { key: 'city', label: 'workspaceSupplierCity', max: 100, required: false, large: false },
  { key: 'taxIdentifier', label: 'workspaceSupplierTaxIdentifier', max: 20, required: false, large: false },
  { key: 'bankDetails', label: 'workspaceSupplierBankReference', max: 10000, required: false, large: true },
  { key: 'notes', label: 'notes', max: 10000, required: false, large: true },
];
export const blankSupplier = (): Record<string, string> => Object.fromEntries(supplierFields.map(x => [x.key, '']));
export function supplierProfile(value: any, legacy = false): any | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;const p: any = {};
  for (const f of supplierFields) { const v = value[f.key] === undefined && legacy && !['name', 'phone', 'email', 'address'].includes(f.key) ? null : value[f.key];if (f.required ? typeof v !== 'string' || !v.trim() || v.length > f.max : v !== null && (typeof v !== 'string' || v.length > f.max)) return null;p[f.key] = v; }return p;
}
export function supplierFormProfile(form: Record<string, string>): any | null {
  const p: any = {};for (const f of supplierFields) { const v = form[f.key]?.trim();if (typeof v !== 'string' || v.length > f.max || f.required && !v) return null;p[f.key] = v || null; }return p.email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) ? null : p;
}
export const sameSupplierProfile = (a: any, b: any): boolean => { const x = supplierProfile(a, true);const y = supplierProfile(b, true);return !!x && !!y && JSON.stringify(x) === JSON.stringify(y); };
