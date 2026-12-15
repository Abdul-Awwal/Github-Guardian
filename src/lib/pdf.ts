import type { AnalysisResult, Severity, Source } from '../types';
import { displayHost, safeUrl } from './sanitize';

type RGB = [number, number, number];

const SEVERITY_RGB: Record<Severity, RGB> = {
  Critical: [185, 28, 28],
  High: [194, 65, 12],
  Medium: [161, 98, 7],
  Low: [29, 78, 216],
  Informational: [87, 83, 78],
};
const INK: RGB = [26, 26, 26];
const MUTED: RGB = [110, 110, 110];
const ACCENT: RGB = [192, 120, 92];

export async function downloadReportPdf(result: AnalysisResult): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const M = 18;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const MAX = W - M * 2;
  let y = M;

  const color = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const ensure = (space: number) => {
    if (y + space > H - M) {
      doc.addPage();
      y = M;
    }
  };
  const text = (value: string, opts: { size: number; bold?: boolean; mono?: boolean; c?: RGB; indent?: number; gap?: number }) => {
    doc.setFont(opts.mono ? 'courier' : 'helvetica', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(opts.size);
    color(opts.c ?? INK);
    const lineH = opts.size * 0.42;
    const lines: string[] = doc.splitTextToSize(value, MAX - (opts.indent ?? 0));
    for (const line of lines) {
      ensure(lineH);
      doc.text(line, M + (opts.indent ?? 0), y);
      y += lineH;
    }
    y += opts.gap ?? 2;
  };
  const sources = (list: Source[], indent: number) => {
    if (!list.length) return;
    text('Sources', { size: 9, bold: true, c: MUTED, indent, gap: 1 });
    for (const s of list) {
      ensure(5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const href = safeUrl(s.url);
      // Only https links become clickable; the real host is always printed next to the title.
      const label: string = doc.splitTextToSize(href ? `${s.title} (${displayHost(href)})` : s.title, MAX - indent)[0];
      if (href) {
        color(ACCENT);
        doc.textWithLink(label, M + indent, y, { url: href });
      } else {
        color(MUTED);
        doc.text(label, M + indent, y);
      }
      y += 4.5;
    }
    y += 2;
  };
  const rule = () => {
    ensure(6);
    doc.setDrawColor(225, 222, 216);
    doc.line(M, y, W - M, y);
    y += 6;
  };

  const { meta, executiveSummary, vulnerabilities, holisticRecommendations } = result;

  text('GITHUB GUARDIAN', { size: 9, bold: true, c: ACCENT, gap: 6 });
  text('Security Report', { size: 22, bold: true, gap: 3 });
  text(`${meta.repo} (${meta.branch})`, { size: 11, mono: true, c: MUTED, gap: 1 });
  text(
    `${meta.filesScanned} files scanned with ${meta.provider} ${meta.model} on ${new Date(meta.scannedAt).toLocaleString()}`,
    { size: 9, c: MUTED, gap: 1 },
  );
  text(
    `${meta.codeStayedLocal ? 'Analyzed by a model running on the local machine. ' : ''}${meta.redactions ? `${meta.redactions} likely secret values were redacted before analysis. ` : ''}AI-generated findings: verify before acting.`,
    { size: 9, c: MUTED, gap: 6 },
  );

  text('Executive summary', { size: 16, bold: true, gap: 3 });
  text(executiveSummary.overview, { size: 10.5, c: [60, 60, 60], gap: 6 });

  if (executiveSummary.prioritizedActions.length) {
    text('Prioritized action plan', { size: 13, bold: true, gap: 4 });
    for (const a of executiveSummary.prioritizedActions) {
      ensure(30);
      text(`${a.rank}. ${a.title}`, { size: 12, bold: true, gap: 1.5 });
      text(`${a.severity.toUpperCase()}  ·  ${a.timeToFix}  ·  ${a.fileName}`, {
        size: 8.5,
        bold: true,
        c: SEVERITY_RGB[a.severity] ?? MUTED,
        indent: 5,
        gap: 2,
      });
      text(a.vulnerabilityDescription, { size: 10, indent: 5, c: [60, 60, 60], gap: 2 });
      text(`Why this rank: ${a.riskRationale}`, { size: 9.5, indent: 5, c: MUTED, gap: 3 });
    }
    rule();
  }

  if (vulnerabilities.length) {
    text(`Detailed findings (${vulnerabilities.length})`, { size: 16, bold: true, gap: 4 });
    for (const v of vulnerabilities) {
      ensure(35);
      const c = SEVERITY_RGB[v.severity] ?? MUTED;
      doc.setFillColor(c[0], c[1], c[2]);
      doc.rect(M, y - 3.5, 1.2, 5, 'F');
      text(`${v.severity.toUpperCase()}  ·  ${v.timeToFix}`, { size: 8.5, bold: true, c, indent: 4, gap: 1.5 });
      text(v.description, { size: 11, bold: true, indent: 4, gap: 1.5 });
      text(`${v.fileName}${v.line ? `:${v.line}` : ''}`, { size: 9, mono: true, c: MUTED, indent: 4, gap: 3 });
      text('Recommendation', { size: 9, bold: true, c: MUTED, indent: 4, gap: 1 });
      text(v.recommendation, { size: 9, mono: true, c: [50, 50, 50], indent: 4, gap: 3 });
      sources(v.sources, 4);
      y += 3;
    }
    rule();
  }

  if (holisticRecommendations.length) {
    text('Holistic recommendations', { size: 16, bold: true, gap: 4 });
    for (const r of holisticRecommendations) {
      ensure(20);
      text(r.title, { size: 11.5, bold: true, gap: 1.5 });
      text(r.description, { size: 10, c: [60, 60, 60], gap: 2 });
      sources(r.sources, 0);
      y += 2;
    }
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    color(MUTED);
    doc.text(`GitHub Guardian · ${meta.repo}`, M, H - 8);
    doc.text(`${i} / ${pages}`, W - M, H - 8, { align: 'right' });
  }

  doc.save(`github-guardian_${meta.repo.replace('/', '_')}.pdf`);
}
