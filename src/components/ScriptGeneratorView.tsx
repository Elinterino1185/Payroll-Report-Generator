import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  ColumnMapping,
  ImportedWorkbook,
  PayrollRules,
  ScriptLanguage,
} from '../types/payroll';
import { generatePayrollScript } from '../utils/scriptGenerators';

interface ScriptGeneratorViewProps {
  workbook: ImportedWorkbook;
  mapping: ColumnMapping;
  rules: PayrollRules;
}

const SCRIPT_TABS: { id: ScriptLanguage; label: string }[] = [
  { id: 'python', label: 'Python' },
  { id: 'apps_script', label: 'Google Apps Script' },
  { id: 'nodejs', label: 'Node.js' },
  { id: 'excel_formulas', label: 'Excel Formulas' },
];

export function ScriptGeneratorView({
  workbook,
  mapping,
  rules,
}: ScriptGeneratorViewProps) {
  const [language, setLanguage] = useState<ScriptLanguage>('python');
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () => generatePayrollScript(language, workbook, mapping, rules),
    [language, workbook, mapping, rules]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generated.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = generated.code;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([generated.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = generated.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Generated Payroll Script</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Automatically synced to <span className="font-mono text-slate-800">{workbook.fileName}</span> (sheet <span className="font-mono text-slate-800">{workbook.activeSheetName}</span>, header row {workbook.headerRowIndex + 1}) and your active pay rules.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center rounded-md bg-slate-100 p-0.5 shrink-0">
            {SCRIPT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setLanguage(tab.id);
                  setCopied(false);
                }}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  language === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-slate-600">{generated.installHint}</div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Script
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download {generated.fileName}
            </button>
          </div>
        </div>
      </div>

      {/* Code Viewport */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
          <span className="font-mono text-slate-200">{generated.fileName}</span>
          <span>{generated.code.split('\n').length} lines · {generated.label}</span>
        </div>
        <pre className="max-h-[600px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-100">
          <code>{generated.code}</code>
        </pre>
      </div>
    </div>
  );
}
