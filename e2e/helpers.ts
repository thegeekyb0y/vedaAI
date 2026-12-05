import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import PDFDocument from "pdfkit";

const buildSyllabusPdf = async (): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc
      .fontSize(12)
      .text(
        "Photosynthesis converts light energy into chemical energy. Chlorophyll absorbs light in the chloroplast.",
      );
    doc.end();
  });

export const signUp = async (page: Page, name: string) => {
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("VerifyPass123!");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL("**/assignments", { timeout: 60_000 });
  await expect(page.locator("main")).toBeVisible();
};

export const createPaperFromTemplate = async (page: Page) => {
  await page.goto("/blueprints");

  const template = page
    .locator("article")
    .filter({ hasText: "Quick 20-Mark Quiz" })
    .first();
  await template.getByRole("link", { name: "Use template" }).click();
  await page.waitForURL("**/blueprints/new?template=quick-quiz");

  await page.getByRole("button", { name: "Save blueprint" }).first().click();
  await page.waitForURL("**/blueprints");

  const savedCard = page
    .locator("article")
    .filter({ hasText: "Quick 20-Mark Quiz" })
    .filter({ has: page.getByRole("button", { name: "Create assignment" }) })
    .first();
  await savedCard.getByRole("button", { name: "Create assignment" }).click();
  await page.waitForURL("**/assignments/create?blueprint=*");

  const pdf = await buildSyllabusPdf();
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "syllabus.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await expect(page.getByText(/1 source selected/)).toBeVisible({
    timeout: 60_000,
  });

  await page.getByRole("button", { name: "Continue to question plan" }).click();
  await page.locator('input[type="date"]:visible').fill("2026-12-31");
  await page.getByRole("button", { name: "Paper details" }).click();

  await page.getByLabel("Subject").fill("Biology");
  await page.getByLabel("Class").fill("8");
  await page.getByRole("button", { name: "Generate paper" }).click();
  await page.waitForURL(/\/assignments\/[0-9a-f-]{36}$/);

  await expect(
    page.getByRole("button", { name: "Save changes" }).first(),
  ).toBeVisible({
    timeout: 90_000,
  });
};

export const editFirstQuestion = async (
  page: Page,
  text = "Edited question from Playwright",
) => {
  await page.getByLabel("Question text").first().fill(text);
  await page.getByLabel("Marks").first().fill("3");
  await page.getByRole("button", { name: "Save changes" }).first().click();
  await expect(page.getByText("Paper saved")).toBeVisible();
};
