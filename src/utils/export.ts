// Zero-dependency Excel (SpreadsheetML) & RFC-4180 CSV exporter with formula-injection protection

function neutralizeFormulaInjection(raw: string): string {
  // Neutralize spreadsheet formula triggers (=, +, -, @, leading tab/CR)
  if (/^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
  return cleaned || 'Report';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRowsToExcel(
  sheetName: string,
  rows: Array<Record<string, string | number>>,
  filename: string,
): void {
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const safeSheet = escapeXml(sanitizeSheetName(sheetName));

  const headerCells = headers
    .map(
      (h) =>
        `<Cell ss:StyleID="hdr"><Data ss:Type="String">${escapeXml(
          neutralizeFormulaInjection(h),
        )}</Data></Cell>`,
    )
    .join('');

  const dataRows = rows
    .map((row) => {
      const cells = headers
        .map((key) => {
          const val = row[key];
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<Cell><Data ss:Type="Number">${val}</Data></Cell>`;
          }
          const str = neutralizeFormulaInjection(String(val ?? ''));
          return `<Cell><Data ss:Type="String">${escapeXml(str)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="hdr">
      <Font ss:Bold="1" ss:Color="#0A2240"/>
      <Interior ss:Color="#FAF8F5" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${safeSheet}">
    <Table>
      <Row>${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerDownload(blob, `${filename}.xls`);
}

export function exportRowsToCsv(
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
): void {
  const escapeCsvCell = (cell: string | number) => {
    const str = neutralizeFormulaInjection(String(cell ?? ''));
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM ensures Telugu characters open properly in Excel
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${filename}.csv`);
}
