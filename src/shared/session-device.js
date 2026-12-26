
export function sessionDeviceLabel(device, russian) {
  const name = String(device || '');
  if (!russian) return name;
  return name.replace(/^Android phone\b/, 'Телефон Android').replace(/^Android tablet\b/, 'Планшет Android');
}
