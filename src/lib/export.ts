import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CycleSummaryReport, WeeklyPeriod, WeeklyResult } from '../types';

export interface ImportedStudentRow {
  student_code: string;
  full_name: string;
  note?: string;
}

export async function parseStudentsFromExcel(file: File): Promise<ImportedStudentRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[firstSheet], { defval: '' });

  return rows
    .map((r) => {
      const entries = Object.entries(r);
      const findVal = (keys: string[]) => {
        for (const [k, v] of entries) {
          const norm = k.trim().toLowerCase();
          if (keys.some((candidate) => norm.includes(candidate))) {
            return String(v ?? '').trim();
          }
        }
        return '';
      };

      const code = findVal(['mã học sinh', 'mã hs', 'ma hs', 'student_code', 'mã số', 'code']);
      const name = findVal(['họ và tên', 'họ tên', 'ho ten', 'full_name', 'tên học sinh', 'học sinh']);
      const note = findVal(['ghi chú', 'ghi chu', 'note']);
      return {
        student_code: code,
        full_name: name,
        note,
      };
    })
    .filter((r) => r.student_code && r.full_name);
}

export function downloadStudentImportTemplate(): void {
  const sample = [
    { 'Mã học sinh': 'HS2620', 'Họ và tên': 'Nguyễn Văn An', 'Ghi chú': '' },
    { 'Mã học sinh': 'HS2621', 'Họ và tên': 'Trần Thị Bình', 'Ghi chú': 'Lớp trưởng' },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Danh_sach_hoc_sinh');
  XLSX.writeFile(wb, 'Mau_nhap_hoc_sinh_FPT_Vinh.xlsx');
}

export function exportWeeklyScoreboardExcel(params: {
  className: string;
  schoolYear: string;
  week: WeeklyPeriod;
  results: WeeklyResult[];
}): void {
  const rows = params.results.map((r, idx) => ({
    STT: idx + 1,
    'Mã HS': r.student_code,
    'Họ và tên': r.student_name,
    'Điểm đầu tuần': r.starting_score,
    'Điểm trừ': r.total_deduction,
    'Điểm cộng': r.total_bonus,
    'Điểm cuối tuần': r.final_score,
    'Xếp loại': r.classification,
    'Nhận xét GVCN': r.teacher_comment || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Tuan_${params.week.week_number}`);
  XLSX.writeFile(
    wb,
    `BangDiem_Lop${params.className}_Tuan${params.week.week_number}_${params.schoolYear}.xlsx`
  );
}

export function exportCycleReportExcel(params: {
  className: string;
  schoolYear: string;
  cycleNumber: number;
  reports: CycleSummaryReport[];
}): void {
  const rows = params.reports.map((r, idx) => ({
    STT: idx + 1,
    'Mã HS': r.student_code,
    'Họ và tên': r.student_name,
    'Điểm TB chu kỳ': r.average_score,
    'Tổng điểm trừ': r.total_deduction,
    'Tổng điểm cộng': r.total_bonus,
    'Chi tiết các tuần': r.weekly_scores
      .map((w) => `T${w.week_number}: ${w.final_score} (${w.classification})`)
      .join(' | '),
    'Nhận xét tổng hợp': r.approved_comments,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `ChuKy_${params.cycleNumber}`);
  XLSX.writeFile(
    wb,
    `BaoCao_ChuKy${params.cycleNumber}_Lop${params.className}_${params.schoolYear}.xlsx`
  );
}

let cachedFonts: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function createVietnamesePdfDoc(orientation: 'portrait' | 'landscape' = 'portrait'): Promise<jsPDF> {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  try {
    if (!cachedFonts) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/api/fonts/dejavu-sans.ttf'),
        fetch('/api/fonts/dejavu-sans-bold.ttf'),
      ]);
      if (regRes.ok && boldRes.ok) {
        cachedFonts = {
          regular: arrayBufferToBase64(await regRes.arrayBuffer()),
          bold: arrayBufferToBase64(await boldRes.arrayBuffer()),
        };
      }
    }
    if (cachedFonts) {
      doc.addFileToVFS('DejaVuSans.ttf', cachedFonts.regular);
      doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
      doc.addFileToVFS('DejaVuSans-Bold.ttf', cachedFonts.bold);
      doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
      doc.setFont('DejaVuSans', 'normal');
    }
  } catch {
    // Fallback to default font if font route fails
  }
  return doc;
}

export async function exportWeeklyScoreboardPdf(params: {
  className: string;
  schoolYear: string;
  teacherName: string;
  week: WeeklyPeriod;
  results: WeeklyResult[];
}): Promise<void> {
  const doc = await createVietnamesePdfDoc('landscape');
  const hasDejaVu = doc.getFontList()['DejaVuSans'] !== undefined;
  const fontName = hasDejaVu ? 'DejaVuSans' : 'helvetica';

  doc.setFont(fontName, 'bold');
  doc.setFontSize(14);
  doc.text(`TRƯỜNG TH, THCS VÀ THPT FPT VINH — BẢNG ĐIỂM NỀ NẾP TUẦN ${params.week.week_number}`, 14, 16);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(10);
  doc.text(
    `Lớp: ${params.className}  |  Năm học: ${params.schoolYear}  |  GVCN: ${params.teacherName}  |  Thời gian: ${params.week.start_date} đến ${params.week.end_date}`,
    14,
    23
  );

  autoTable(doc, {
    startY: 28,
    styles: { font: fontName, fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    head: [['STT', 'Mã HS', 'Họ và tên', 'Đầu tuần', 'Điểm trừ', 'Điểm cộng', 'Cuối tuần', 'Xếp loại', 'Nhận xét GVCN']],
    body: params.results.map((r, i) => [
      i + 1,
      r.student_code,
      r.student_name,
      r.starting_score,
      r.total_deduction > 0 ? `-${r.total_deduction}` : '0',
      r.total_bonus > 0 ? `+${r.total_bonus}` : '0',
      r.final_score,
      r.classification,
      r.teacher_comment || '',
    ]),
  });

  doc.save(`BangDiem_Lop${params.className}_Tuan${params.week.week_number}.pdf`);
}

export async function exportCycleReportPdf(params: {
  className: string;
  schoolYear: string;
  teacherName: string;
  cycleNumber: number;
  reports: CycleSummaryReport[];
}): Promise<void> {
  const doc = await createVietnamesePdfDoc('landscape');
  const hasDejaVu = doc.getFontList()['DejaVuSans'] !== undefined;
  const fontName = hasDejaVu ? 'DejaVuSans' : 'helvetica';

  doc.setFont(fontName, 'bold');
  doc.setFontSize(14);
  doc.text(`TRƯỜNG TH, THCS VÀ THPT FPT VINH — BÁO CÁO TỔNG HỢP CHU KỲ ${params.cycleNumber} (4 TUẦN)`, 14, 16);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(10);
  doc.text(`Lớp: ${params.className}  |  Năm học: ${params.schoolYear}  |  GVCN: ${params.teacherName}`, 14, 23);

  autoTable(doc, {
    startY: 28,
    styles: { font: fontName, fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    head: [['STT', 'Mã HS', 'Họ và tên', 'Điểm TB', 'Tổng trừ', 'Tổng cộng', 'Điểm các tuần', 'Nhận xét tổng hợp']],
    body: params.reports.map((r, i) => [
      i + 1,
      r.student_code,
      r.student_name,
      r.average_score,
      r.total_deduction > 0 ? `-${r.total_deduction}` : '0',
      r.total_bonus > 0 ? `+${r.total_bonus}` : '0',
      r.weekly_scores.map((w) => `T${w.week_number}: ${w.final_score} (${w.classification})`).join('\n'),
      r.approved_comments,
    ]),
  });

  doc.save(`BaoCao_ChuKy${params.cycleNumber}_Lop${params.className}.pdf`);
}
