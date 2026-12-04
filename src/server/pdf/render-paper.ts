import "server-only";
import PDFDocument from "pdfkit";
import type { PaperMeta, StoredPaper } from "@/server/db/types";

interface MCQOption {
  label: string;
  text: string;
}

interface MCQParsed {
  questionText: string;
  options: MCQOption[];
}

function parseMCQOptions(text: string): MCQParsed | null {
  const aIdx = text.search(/\(a\)/i);
  if (aIdx === -1) return null;
  const questionText = text.slice(0, aIdx).trim();
  const matches = [...text.matchAll(/\(([a-d])\)\s*([^(\n]+)/gi)];
  if (matches.length < 2) return null;
  return {
    questionText,
    options: matches.map((match) => ({
      label: (match[1] ?? "").toUpperCase(),
      text: (match[2] ?? "").replace(/^[a-d][.)]\s*/i, "").trim(),
    })),
  };
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + needed > bottom) doc.addPage();
}

export type PdfVariant = "student" | "answer-key";

export const safePdfFilename = (title: string, variant: PdfVariant): string => {
  const slug =
    title
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "assignment";
  return `${slug}-${variant}.pdf`;
};

/**
 * Renders the paper. Answer keys are ONLY included for the explicit
 * `answer-key` variant, so a student copy can never leak answers.
 */
export const renderPaperPdf = async (args: {
  title: string;
  paperMeta: PaperMeta | null;
  paper: StoredPaper;
  variant: PdfVariant;
}): Promise<Buffer> => {
  const { title, paperMeta: meta, paper, variant } = args;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 55, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const L = doc.page.margins.left;
    const R = doc.page.width - doc.page.margins.right;
    const pageW = R - L;

    if (variant === "answer-key") {
      doc
        .fontSize(11)
        .font("Helvetica-Bold")
        .fillColor("#b45309")
        .text("ANSWER KEY — NOT FOR STUDENTS", { align: "center" });
      doc.fillColor("#000000");
      doc.moveDown(0.6);
    }

    // ── Header ────────────────────────────────────────────────
    if (meta?.schoolName) {
      doc
        .fontSize(16)
        .font("Helvetica-Bold")
        .text(meta.schoolName, { align: "center" });
      doc.moveDown(0.25);
    }

    const subject = meta?.subject || title;
    doc
      .fontSize(12)
      .font("Helvetica-Bold")
      .text(`Subject: ${subject}`, { align: "center" });
    doc.moveDown(0.15);

    if (meta?.className) {
      const classLine = meta.section
        ? `Class: ${meta.className}   |   Section: ${meta.section}`
        : `Class: ${meta.className}`;
      doc.fontSize(11).font("Helvetica").text(classLine, { align: "center" });
    }

    doc.moveDown(0.5);

    // ── Time + marks ──────────────────────────────────────────
    const rowY = doc.y;
    doc
      .fontSize(11)
      .font("Helvetica-Bold")
      .text(`Time Allowed: ${meta?.timeAllowed || "—"}`, L, rowY, {
        width: pageW / 2,
        align: "left",
      });
    doc
      .fontSize(11)
      .font("Helvetica-Bold")
      .text(`Maximum Marks: ${meta?.maxMarks || "—"}`, L + pageW / 2, rowY, {
        width: pageW / 2,
        align: "right",
      });
    doc.y = rowY + 18;
    doc.moveDown(0.4);

    if (meta?.instructions) {
      doc
        .fontSize(9)
        .font("Helvetica-Oblique")
        .text(meta.instructions, { align: "right" });
      doc.moveDown(0.25);
    }

    // ── Student fields ────────────────────────────────────────
    const nameY = doc.y;
    doc
      .fontSize(10)
      .font("Helvetica")
      .text("Name: _______________________", L, nameY);
    doc
      .fontSize(10)
      .font("Helvetica")
      .text("Roll No: ____________", L + pageW * 0.6, nameY);
    doc.y = nameY + 14;
    doc.fontSize(10).font("Helvetica").text("Date: _______________________", L);
    doc.moveDown(0.6);

    // ── Sections ──────────────────────────────────────────────
    let qCounter = 1;

    for (const section of paper.sections) {
      ensureSpace(doc, 60);

      doc
        .fontSize(13)
        .font("Helvetica-Bold")
        .text(section.title, L, doc.y, { width: pageW, align: "left" });
      doc.moveDown(0.25);
      doc
        .fontSize(9)
        .font("Helvetica-Oblique")
        .text(section.instruction, L, doc.y, { width: pageW, align: "left" });
      doc.moveDown(0.7);

      for (const question of section.questions) {
        const mcq = question.options?.length
          ? { questionText: question.text, options: question.options }
          : parseMCQOptions(question.text);
        const marksLabel = `[${question.marks} Mark${question.marks !== 1 ? "s" : ""}]`;

        if (mcq) {
          ensureSpace(doc, 70);

          const stemPrefix = `Q${qCounter}. `;
          const stemText = `${mcq.questionText}  ${marksLabel}`;
          const prefixW = doc.widthOfString(stemPrefix);

          doc
            .fontSize(11)
            .font("Helvetica-Bold")
            .text(stemPrefix, L, doc.y, { continued: true, width: pageW });
          doc
            .fontSize(11)
            .font("Helvetica")
            .text(stemText, { width: pageW - prefixW });

          doc.moveDown(0.4);

          const colW = (pageW - 30) / 2;
          const col1X = L + 18;
          const col2X = col1X + colW + 12;
          const options = mcq.options;

          for (let i = 0; i < options.length; i += 2) {
            const opt1 = options[i];
            const opt2 = options[i + 1];

            ensureSpace(doc, 20);
            const rowStartY = doc.y;

            if (opt1) {
              doc
                .fontSize(10)
                .font("Helvetica")
                .text(`(${opt1.label}) ${opt1.text}`, col1X, rowStartY, {
                  width: colW,
                });
            }
            const afterLeftY = doc.y;

            if (opt2) {
              doc
                .fontSize(10)
                .font("Helvetica")
                .text(`(${opt2.label}) ${opt2.text}`, col2X, rowStartY, {
                  width: colW,
                });
            }
            const afterRightY = doc.y;

            doc.y = Math.max(afterLeftY, afterRightY) + 4;
          }

          doc.moveDown(0.85);
        } else {
          ensureSpace(doc, 40);

          const stemPrefix = `Q${qCounter}. `;
          const prefixW = doc.widthOfString(stemPrefix);

          doc
            .fontSize(11)
            .font("Helvetica-Bold")
            .text(stemPrefix, L, doc.y, { continued: true, width: pageW });
          doc
            .fontSize(11)
            .font("Helvetica")
            .text(`${question.text}  ${marksLabel}`, {
              width: pageW - prefixW,
            });

          doc.moveDown(0.9);
        }

        qCounter += 1;
      }

      doc.moveDown(0.5);
    }

    // ── Answer key (explicit variant only) ────────────────────
    if (variant === "answer-key") {
      doc.addPage();
      doc
        .fontSize(16)
        .font("Helvetica-Bold")
        .text("Answer Key & Marking Scheme", { align: "center" });
      doc.moveDown(1);

      let answerCounter = 1;
      for (const section of paper.sections) {
        for (const question of section.questions) {
          ensureSpace(doc, 48);

          const prefix = `Q${answerCounter}. `;
          const prefixW = doc.widthOfString(prefix);

          doc
            .fontSize(11)
            .font("Helvetica-Bold")
            .text(prefix, L, doc.y, { continued: true, width: pageW });
          doc
            .fontSize(11)
            .font("Helvetica")
            .text(question.answer, { width: pageW - prefixW });

          if (question.rubric) {
            doc.moveDown(0.2);
            doc
              .fontSize(9)
              .font("Helvetica-Oblique")
              .text(`Marking scheme: ${question.rubric}`, {
                width: pageW - prefixW,
                indent: prefixW,
              });
          }

          doc.moveDown(0.6);
          answerCounter += 1;
        }
      }
    }

    doc.end();
  });
};
