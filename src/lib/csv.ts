function sanitizeCsvText(value: string): string {
  // Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) on text fields
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(value: string | number | null | undefined, isNumeric = false): string {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  const safe = isNumeric ? raw : sanitizeCsvText(raw);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<{ value: string | number | null | undefined; numeric?: boolean }>>
): void {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell.value, Boolean(cell.numeric))).join(',')
  );

  // UTF-8 BOM ensures Microsoft Excel and LibreOffice open ZMW & special characters cleanly
  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
