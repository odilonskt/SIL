/** Escapa um valor pra uma célula CSV (RFC 4180: aspas duplas quando necessário). */
function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Gera um CSV a partir de linhas de objetos e dispara o download no navegador. */
export function downloadCsv<T extends Record<string, unknown>>(
  filename: string,
  columns: { key: keyof T; label: string }[],
  rows: T[],
): void {
  const header = columns.map((col) => escapeCsvCell(col.label)).join(",");
  const body = rows
    .map((row) => columns.map((col) => escapeCsvCell(row[col.key])).join(","))
    .join("\n");
  const csv = `${header}\n${body}`;

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
