import { useRef, useState } from 'react';
import { Download, Pencil, Printer } from 'lucide-react';
import { ComputedEmployeeSummary, SchoolSettings } from '../../types/dtr';
import {
  compareByOldestEmpNo,
  MONTH_NAMES,
  resolvePayrollGroup,
} from '../../utils/dtrEngine';
import { DEPED_SEAL_SRC } from '../../utils/depedSeal';

export type TransmittalGroup = 'JHS' | 'SHS';

interface TransmittalViewProps {
  summaries: ComputedEmployeeSummary[];
  settings: SchoolSettings;
  month: number;
  year: number;
  group: TransmittalGroup;
  onUpdateSchoolAssignment: (employeeId: string, assignment: string) => void;
  onExportSingleTransmittal: (group: TransmittalGroup) => void;
  onExportBothTransmittals: () => void;
  onExportWorkbook: () => void;
}

function formatSchoolDisplayLine(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';
  const keepUpper = new Set(['NHS', 'SHS', 'ES', 'IS', 'MEM', 'CS']);
  return trimmed
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (keepUpper.has(upper)) return upper;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

function extractRegionFilipino(regionDivision: string): string {
  const match = (regionDivision || '').match(/\bREGION\s+([IVXLCDM]+|\d+)\b/i);
  if (match) return `Rehiyon ${match[1].toUpperCase()}`;
  return '';
}

function SchoolAssignmentCell({
  employeeName,
  value,
  defaultValue,
  onSave,
}: {
  employeeName: string;
  value?: string;
  defaultValue: string;
  onSave: (nextValue: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const skipCommitRef = useRef(false);

  const displayText = (value ?? '').trim() || defaultValue;

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    const current = (value ?? '').trim();
    // If user didn't change the default fallback, keep saved value unset so future default changes still apply
    if (!current && trimmed === defaultValue.trim()) {
      return;
    }
    if (trimmed !== current) {
      onSave(trimmed);
    }
  };

  return (
    <td className="group/assign relative border border-black px-1 py-0.5 text-center">
      <div className="relative flex items-center print:hidden">
        <input
          type="text"
          value={focused ? draft : displayText}
          onFocus={() => {
            skipCommitRef.current = false;
            setDraft((value ?? '').trim() || defaultValue);
            setFocused(true);
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (!skipCommitRef.current) {
              commitDraft(draft);
            }
            skipCommitRef.current = false;
            setFocused(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              skipCommitRef.current = true;
              setDraft((value ?? '').trim() || defaultValue);
              setFocused(false);
              e.currentTarget.blur();
            }
          }}
          placeholder="Enter school/assignment"
          title="Click to edit School/Assignment (leave blank to use default)"
          aria-label={`School or assignment for ${employeeName}`}
          className="w-full rounded border border-dashed border-slate-300 bg-transparent px-1.5 py-0.5 pr-4 text-center font-serif text-[11px] text-black placeholder:text-slate-400 hover:border-teal-600 hover:bg-teal-50/40 focus:border-solid focus:border-teal-600 focus:bg-white focus:outline-none"
        />
        {!focused && (
          <Pencil
            aria-hidden="true"
            className="pointer-events-none absolute right-1 h-2.5 w-2.5 text-slate-400 opacity-0 transition-opacity group-hover/assign:opacity-100"
          />
        )}
      </div>
      <span className="hidden font-serif text-[11px] text-black print:inline">
        {displayText}
      </span>
    </td>
  );
}

export function TransmittalView({
  summaries,
  settings,
  month,
  year,
  group,
  onUpdateSchoolAssignment,
  onExportSingleTransmittal,
  onExportBothTransmittals,
  onExportWorkbook,
}: TransmittalViewProps) {
  const handlePrintPdf = () => {
    window.print();
  };

  const isShs = group === 'SHS';

  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const districtValue = (settings.districtName || '').trim();
  const divisionLine = (settings.divisionHeaderLine || '').trim();
  const defaultSchoolAssign = (
    settings.transmittalSchoolLabel || settings.schoolName || ''
  ).trim();
  const regionLine = extractRegionFilipino(settings.regionDivision);
  const psdsName = (settings.psdsName || '').trim();
  const psdsTitle = (settings.psdsTitle || '').trim();
  const psdsDistrict = (
    settings.psdsDistrict || (districtValue ? `${districtValue} District` : '')
  ).trim();

  const list = summaries
    .filter((s) => resolvePayrollGroup(s.employee) === group)
    .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

  const titleLabel = `${group} Transmittal`;
  const pdfLabel = `${group} Transmittal PDF`;

  return (
    <div className="space-y-5">
      {/* Action Bar */}
      <div className="no-print flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--app-ink)]">
            {titleLabel}
          </h2>
          <p className="mt-1 text-sm text-[var(--app-ink-secondary)]">
            {isShs ? 'Senior High School' : 'Junior High School'} ·{' '}
            <span className="font-mono font-medium text-[var(--app-ink)] tabular-nums">
              {list.length}
            </span>{' '}
            employee{list.length === 1 ? '' : 's'} · Formatted for 8&quot; × 13&quot; portrait with 0.2&quot; margins · Click any School/Assignment cell to customize.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
            {pdfLabel}
          </button>

          <button
            type="button"
            onClick={() => onExportSingleTransmittal(group)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1a2c25] px-3 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-[#243d33] dark:bg-[#243c32] dark:hover:bg-[#2d4b3f] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export {group} Transmittal
          </button>

          <button
            type="button"
            onClick={onExportBothTransmittals}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            JHS &amp; SHS Transmittals
          </button>

          <button
            type="button"
            onClick={onExportWorkbook}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
            Full Workbook
          </button>
        </div>
      </div>

      {/* Printable 8" x 13" Portrait Folio Sheet (0.2" margins all sides) */}
      <div className="transmittal-print-sheet mx-auto max-w-[820px] overflow-x-auto rounded-xl border border-[var(--app-border)] bg-white p-5 text-black shadow-sm sm:p-8">
        {/* DepEd Official Filipino Letterhead */}
        <div className="text-center text-black">
          <img
            src={DEPED_SEAL_SRC}
            alt="Department of Education Seal"
            className="mx-auto mb-1.5 h-14 w-14 object-contain"
          />
          <div className="font-serif text-[11px] leading-tight">
            Republika ng Pilipinas
          </div>
          <div
            className="text-[18px] leading-tight font-bold"
            style={{
              fontFamily:
                '"Old English Text MT", "UnifrakturMaguntia", "Times New Roman", Georgia, serif',
            }}
          >
            Kagawaran ng Edukasyon
          </div>
          <div className="font-serif text-[11px] font-bold leading-tight">
            {regionLine}
          </div>
          <div className="font-serif text-[11.5px] font-bold tracking-wide leading-tight uppercase">
            {divisionLine}
          </div>
          <div className="mt-1.5 border-b-[3px] border-double border-black" />
        </div>

        {/* Document Title */}
        <div className="mt-2.5 text-center font-serif text-[12.5px] font-bold text-black">
          {isShs
            ? 'Transmittal of Summary List of SHS Teaching and Non-Teaching Personnel'
            : 'Transmittal of Summary List of Teaching and Non-Teaching Personnel'}
        </div>

        {/* District & Month Covered */}
        <div className="mt-3 space-y-0.5 font-serif text-[11px] text-black">
          <div className="flex items-baseline gap-2">
            <span className="min-w-[130px]">District:</span>
            <span className="font-bold">{districtValue}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="min-w-[130px]">Month/Period Covered:</span>
            <span className="font-bold">{monthLabel}</span>
          </div>
        </div>

        {/* Main 6-Column Bordered Table */}
        <div className="mt-2">
          <table className="transmittal-print-table w-full border-collapse border-[1.5px] border-black font-serif text-[11px] text-black">
            <thead>
              <tr className="bg-white text-center font-bold">
                <th className="w-9 border border-black px-1.5 py-1.5 whitespace-nowrap">
                  No.
                </th>
                <th className="w-[108px] border border-black px-1.5 py-1.5 leading-tight">
                  CORRECT EMPLOYEE NUMBER
                  <br />
                  <span className="text-[10px]">(Sequential Order)</span>
                </th>
                <th className="border border-black px-2 py-1.5 whitespace-nowrap">
                  Name of Employee
                </th>
                <th className="w-[95px] border border-black px-2 py-1.5 whitespace-nowrap">
                  Position
                </th>
                <th className="w-[125px] border border-black px-2 py-1.5 whitespace-nowrap">
                  School/Assignment
                </th>
                <th className="w-[145px] border border-black px-2 py-1.5 whitespace-nowrap">
                  {isShs ? 'Remark:' : 'Remarks'}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((s, idx) => (
                <tr key={s.employee.id} className="hover:bg-slate-50/70">
                  <td className="border border-black px-1.5 py-1 text-center font-mono tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-center font-mono tabular-nums whitespace-nowrap">
                    {s.employee.empNo || ''}
                  </td>
                  <td className="border border-black px-2 py-1 text-left">
                    {s.employee.name}
                  </td>
                  <td className="border border-black px-2 py-1 text-center whitespace-nowrap">
                    {s.employee.positionTitle}
                  </td>
                  <SchoolAssignmentCell
                    employeeName={s.employee.name}
                    value={s.schoolAssignment}
                    defaultValue={defaultSchoolAssign}
                    onSave={(nextVal) => onUpdateSchoolAssignment(s.employee.id, nextVal)}
                  />
                  <td className="border border-black px-2 py-1 text-center">
                    {s.remarksText}
                  </td>
                </tr>
              ))}

              {list.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="h-12 border border-black px-4 py-6 text-center font-sans text-xs text-slate-500"
                  >
                    <span className="no-print">
                      {summaries.length === 0
                        ? 'No employees loaded yet. Upload your DataSet roster to populate this Transmittal.'
                        : `No ${group} employees found in your current roster.`}
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Two Stacked Bordered Certification Blocks matching JHS / SHS Transmittal format */}
        <div className="mt-2 font-serif text-[10.5px] leading-snug text-black">
          {/* Block 1: Prepared by */}
          <div className="print-avoid-break border-[1.5px] border-black px-3 py-2.5">
            <div className="text-center font-bold tracking-wide">
              CERTIFICATION
            </div>
            <p className="mt-3 text-justify">
              I hereby certify that the foregoing information is the true, correct, and complete record of absences, undertime, separation from the service, transfers, and other personnel actions, if any, incurred by the above-listed personnel, based on and taken from the entries in the accompanying Monthly Payroll Worksheet and Report of Service.
            </p>
            <div className="mt-4">Prepared by:</div>
            <div className="mt-7">
              <div className="font-bold uppercase">
                {settings.preparedByName}
              </div>
              <div>{settings.preparedByTitle}</div>
              <div>{formatSchoolDisplayLine(settings.schoolName)}</div>
            </div>
          </div>

          {/* Block 2: Certified Correct (District Supervisor) */}
          <div className="print-avoid-break border-x-[1.5px] border-b-[1.5px] border-black px-3 py-2.5">
            <div className="text-center font-bold tracking-wide">
              CERTIFICATION
            </div>
            <p className="mt-3 text-justify">
              I hereby certify that the foregoing information is the true, correct, and complete record of absences, undertime, separation from the service, transfers, and other personnel actions, if any, based on the above-listed personnel review conducted vis-a-vis the corresponding Monthly Payroll Worksheet and Report of Service (MPWRS).
            </p>
            <div className="mt-4">Certified Correct:</div>
            <div className="mt-7">
              <div className="font-bold uppercase">{psdsName}</div>
              <div>{psdsTitle}</div>
              <div>{psdsDistrict}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
