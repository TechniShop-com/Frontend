// Przybliżony kolor próbki dla nazwy koloru produktu (np. "Fioletowy", "Czarna").
export const getColorHex = (colorName: string): string => {
  const c = colorName.toLowerCase();
  if (c.includes('fiolet')) return '#7C3AED';
  if (c.includes('czarn')) return '#18181B';
  if (c.includes('biał')) return '#FFFFFF';
  if (c.includes('szar')) return '#94A3B8';
  if (c.includes('srebrn')) return '#CBD5E1';
  if (c.includes('granat')) return '#1E3A8A';
  if (c.includes('niebiesk')) return '#2563EB';
  if (c.includes('czerwon')) return '#DC2626';
  if (c.includes('zielon')) return '#16A34A';
  if (c.includes('beż') || c.includes('kremow')) return '#E7DCC8';
  return '#8B5CF6';
};
