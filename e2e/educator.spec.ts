import { expect, test } from "@playwright/test";
import {
  createPaperFromTemplate,
  editFirstQuestion,
  signUp,
} from "./helpers";

test("desktop educator flow: blueprint → generation → edit → bank → dual PDF", async ({
  page,
}) => {
  await signUp(page, "Desktop Teacher");
  await createPaperFromTemplate(page);

  await expect(page.getByText("Grounded in").first()).toBeVisible();
  await expect(page.getByText(/Syllabus · p\.1/).first()).toBeVisible();

  await editFirstQuestion(page);

  await page.getByRole("button", { name: "Save to bank" }).first().click();
  await expect(page.getByText("Saved to question bank")).toBeVisible();

  await page
    .getByRole("button", { name: /Question bank|Bank/ })
    .first()
    .click();
  const bank = page.getByRole("dialog", { name: "Question bank" });
  await expect(bank).toBeVisible();
  await expect(
    bank.getByText("Edited question from Playwright"),
  ).toBeVisible();

  await bank.getByRole("button", { name: /Add to/ }).first().click();
  await expect(page.getByText("Question added to the paper")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bank).toBeHidden();

  await page.getByRole("button", { name: "Preview" }).click();
  const preview = page.getByRole("dialog", { name: "Paper preview" });
  await expect(preview).toBeVisible();
  expect(
    await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="dialog"]')),
    ),
  ).toBe(true);
  await expect(
    preview.getByRole("tab", { name: "Student paper" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    preview.getByRole("heading", { name: "Answer Key & Marking Scheme" }),
  ).toHaveCount(0);
  await expect(preview.getByText(/MOCK_ANSWER/)).toHaveCount(0);

  await preview.getByRole("tab", { name: "Answer key" }).click();
  await expect(
    preview.getByRole("heading", { name: "Answer Key & Marking Scheme" }),
  ).toBeVisible();
  await expect(preview.getByText(/MOCK_ANSWER/).first()).toBeVisible();

  const studentDownload = page.waitForEvent("download");
  await preview
    .getByRole("button", { name: "Download student PDF" })
    .click();
  await studentDownload;

  const keyDownload = page.waitForEvent("download");
  await preview.getByRole("button", { name: "Download answer key" }).click();
  await keyDownload;

  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="dialog"]')),
    ),
  ).toBe(true);

  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
});
