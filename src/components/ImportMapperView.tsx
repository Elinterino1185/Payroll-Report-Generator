import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { FIELD_DEFINITIONS } from '../data/presets';
import {
  ColumnMapping,
  ImportedWorkbook,
  PayrollFieldKey,
  PayrollRules,
} from '../types/payroll';
import {
  columnIndexToLetter,
  getActiveSheet,
  getSheetHeaders,
} from '../utils/payrollEngine';
import { buildTemplateSchemaText } from '../utils/excelIO';

interface ImportMapperViewProps {
  workbook: ImportedWorkbook;
  mapping: ColumnMapping;
  rules: PayrollRules;
  importError: string | null;
  onTriggerUpload: () => void;
  onPasteImport: (rawText: string) => void;
  onDownloadTemplate: () => void;
  onLoadSample: () => void;
  onChangeSheet: (sheetName: string) => void;
  onChangeHeaderRow: (rowIndex: number) => void;
  onUpdateMapping: (field: PayrollFieldKey, columnIndex: number | null) => void;
  onAutoMap: () => void;
  onProceedToPayroll: () => void;
}

export function ImportMapperView({
  workbook,
  mapping,
  rules,
  importError,
  onTriggerUpload,
  onPasteImport,
  onDownloadTemplate,
  onLoadSample,
  onChangeSheet,
  onChangeHeaderRow,
  onUpdateMapping,
  onAutoMap,
  onProceedToPayroll,
}: ImportMapperViewProps) {
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [maskValues, setMaskValues] = useState(true);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [showSchemaPreview, setShowSchemaPreview] = useState(false);

  const activeSheet = getActiveSheet(workbook);
  const headers = getSheetHeaders(workbook);
  const firstDataRow = activeSheet?.rows[workbook.headerRowIndex + 1] || [];
  const previewRows = activeSheet?.rows.slice(0, 6) || [];
  const totalDetectedFormulas = workbook.sheets.reduce(
    (sum, s) => sum + (s.formulas?.length || 0),
    0
  );
  const schemaText = useMemo(
    () => buildTemplateSchemaText(workbook, maskValues),
    [workbook, maskValues]
  );

  const handleCopySchema = async () => {
    try {
      await navigator.clipboard.writeText(schemaText);
      setCopiedSchema(true);
      setTimeout(() => setCopiedSchema(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = schemaText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedSchema(true);
      setTimeout(() => setCopiedSchema(false), 1800);
    }
  };

  const handlePasteSubmit = () => {
    if (!pasteText.trim()) return;
    onPasteImport(pasteText);
    setPasteMode(false);
    setPasteText('');
  };

  const groups: { id: 'identity' | 'earnings' | 'attendance' | 'deductions'; label: string }[] = [
    { id: 'identity', label: 'Employee Details' },
    { id: 'earnings', label: 'Rates & Earnings' },
    { id: 'attendance', label: 'Attendance & Time' },
    { id: 'deductions', label: 'Deductions & Tax' },
  ];

  const mappedCount = Object.values(mapping).filter((v) => v !== null).length;

  return (
    <div className="space-y-6">
      {/* Upload & Paste Panel */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Import Excel or CSV Workbook</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Files are parsed locally inside your browser — payroll data never leaves your device.
            </p>
          </div>
          <div className="inline-flex items-center rounded-md bg-slate-100 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setPasteMode(false)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                !pasteMode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setPasteMode(true)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                pasteMode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Paste Rows
            </button>
          </div>
        </div>

        <div className="p-5">
          {importError && (
            <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {importError}
            </div>
          )}

          {!pasteMode ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center">
              <FileSpreadsheet className="h-9 w-9 text-teal-700" strokeWidth={1.5} />
              <div className="mt-3 text-sm font-medium text-slate-900">
                Drop your Excel workbook here, or select a file
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Supports .xlsx, .xls, .csv, and .ods spreadsheets · Multi-sheet workbooks supported
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onTriggerUpload}
                  className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Choose Excel File
                </button>
                <button
                  type="button"
                  onClick={onDownloadTemplate}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Blank Template
                </button>
                <button
                  type="button"
                  onClick={onLoadSample}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Load Sample Data
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-800">
                Copy cells directly from Excel or Google Sheets (including the header row) and paste below:
              </label>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={7}
                placeholder={'Employee ID\tEmployee Name\tDaily Rate\tDays Worked\tOT Hours\nEMP-01\tMaria Santos\t650\t11\t4'}
                className="w-full rounded-md border border-slate-300 bg-white p-3 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasteText('')}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handlePasteSubmit}
                  disabled={!pasteText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Import Pasted Rows
                </button>
              </div>
            </div>
          )}

          {/* Active Workbook Sheet & Header Row Selector */}
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 md:grid-cols-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Current File</div>
              <div className="mt-1 truncate font-mono text-sm font-medium text-slate-900">
                {workbook.fileName}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {(workbook.fileSizeBytes / 1024).toFixed(1)} KB · {workbook.sheets.length} sheet{workbook.sheets.length === 1 ? '' : 's'}
                {workbook.isSample ? ' · Sample' : ''}
              </div>
            </div>
            <div>
              <label htmlFor="sheet-select" className="block text-xs font-medium text-slate-500">
                Worksheet Tab
              </label>
              <select
                id="sheet-select"
                value={workbook.activeSheetName}
                onChange={(e) => onChangeSheet(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              >
                {workbook.sheets.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name} ({s.rows.length} rows)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="header-row-select" className="block text-xs font-medium text-slate-500">
                Header Row
              </label>
              <select
                id="header-row-select"
                value={workbook.headerRowIndex}
                onChange={(e) => onChangeHeaderRow(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              >
                {Array.from({ length: Math.min(10, activeSheet?.rows.length || 1) }, (_, idx) => (
                  <option key={idx} value={idx}>
                    Row {idx + 1} — {(activeSheet?.rows[idx] || []).slice(0, 3).filter(Boolean).join(', ') || 'Empty'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Copy Structure & Detected Formulas Bar */}
          <div className="mt-5 flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                Using a custom Excel template?
              </div>
              <div className="mt-0.5 text-xs text-slate-600">
                {workbook.sheets.length} sheet{workbook.sheets.length === 1 ? '' : 's'} · {headers.length} columns ·{' '}
                {totalDetectedFormulas} formula{totalDetectedFormulas === 1 ? '' : 's'} detected. Copy this layout summary to paste into chat.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={maskValues}
                  onChange={(e) => setMaskValues(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Hide values
              </label>
              <button
                type="button"
                onClick={() => setShowSchemaPreview((v) => !v)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {showSchemaPreview ? 'Hide Preview' : 'Preview'}
              </button>
              <button
                type="button"
                onClick={handleCopySchema}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {copiedSchema ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-teal-300" />
                    Copied Layout
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Structure &amp; Formulas
                  </>
                )}
              </button>
            </div>
          </div>

          {showSchemaPreview && (
            <pre className="mt-3 max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
              {schemaText}
            </pre>
          )}
        </div>
      </div>

      {/* Column Mapping Matrix */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Column Mapping</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {mappedCount} of {FIELD_DEFINITIONS.length} fields mapped from <span className="font-mono text-slate-800">{workbook.activeSheetName}</span>. Generated scripts follow this exact column layout.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onAutoMap}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Auto-Match Columns
            </button>
            <button
              type="button"
              onClick={onProceedToPayroll}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              View Payroll Register
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {groups.map((group) => {
            const fields = FIELD_DEFINITIONS.filter((f) => f.group === group.id);
            return (
              <div key={group.id} className="px-5 py-4">
                <h3 className="mb-3 text-xs font-semibold text-slate-500">{group.label}</h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {fields.map((field) => {
                    const selectedIdx = mapping[field.key];
                    const sampleVal =
                      selectedIdx !== null && selectedIdx !== undefined
                        ? firstDataRow[selectedIdx]
                        : undefined;
                    const isRequiredMissing =
                      field.required && (selectedIdx === null || selectedIdx === undefined);

                    return (
                      <div key={field.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`map-${field.key}`}
                            className="text-xs font-medium text-slate-800"
                          >
                            {field.label}
                            {field.required && (
                              <span className="ml-1 text-rose-600">*</span>
                            )}
                          </label>
                          {selectedIdx !== null && sampleVal !== undefined && String(sampleVal).trim() !== '' && (
                            <span className="truncate font-mono text-[11px] text-slate-500 max-w-[120px]">
                              e.g. {String(sampleVal)}
                            </span>
                          )}
                        </div>
                        <select
                          id={`map-${field.key}`}
                          value={selectedIdx === null ? '' : String(selectedIdx)}
                          onChange={(e) =>
                            onUpdateMapping(
                              field.key,
                              e.target.value === '' ? null : Number(e.target.value)
                            )
                          }
                          className={`w-full rounded-md border bg-white px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15 ${
                            isRequiredMissing
                              ? 'border-amber-400 text-amber-900'
                              : 'border-slate-300 text-slate-800'
                          }`}
                        >
                          <option value="">Not mapped (use 0)</option>
                          {headers.map((header, idx) => (
                            <option key={idx} value={idx}>
                              {columnIndexToLetter(idx)} · {header}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-slate-500">{field.description}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Raw Spreadsheet Preview */}
      {previewRows.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
            <h3 className="text-sm font-semibold text-slate-900">Raw Sheet Preview</h3>
            <span className="text-xs text-slate-500">
              Showing first {previewRows.length} of {activeSheet?.rows.length || 0} rows · Highlighted row is header ({rules.payBasis} basis)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="w-10 border-r border-slate-200 px-2.5 py-1.5 text-center">#</th>
                  {headers.map((_, idx) => (
                    <th key={idx} className="border-r border-slate-100 px-2.5 py-1.5 text-center">
                      {columnIndexToLetter(idx)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.map((row, rIdx) => {
                  const isHeader = rIdx === workbook.headerRowIndex;
                  return (
                    <tr
                      key={rIdx}
                      onClick={() => onChangeHeaderRow(rIdx)}
                      title="Click to use this row as the header row"
                      className={`cursor-pointer transition-colors ${
                        isHeader
                          ? 'bg-teal-50/80 font-semibold text-teal-950'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <td className="border-r border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-center text-slate-500">
                        {rIdx + 1}
                      </td>
                      {headers.map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="max-w-[160px] truncate border-r border-slate-100 px-2.5 py-1.5 whitespace-nowrap"
                        >
                          {row[cIdx] !== undefined && row[cIdx] !== null
                            ? String(row[cIdx])
                            : ''}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
