import { expect, type Page, test } from "@playwright/test";
import { createPaperFromTemplate, editFirstQuestion, signUp } from "./helpers";

const assertNoHorizontalOverflow = async (page: Page) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
};

const assertTouchTargets = async (page: Page) => {
  const small = await page.evaluate(() => {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(
        "button, input, select, textarea",
      ),
    );

    return elements
      .filter((element) => {
        if (
          element instanceof HTMLInputElement &&
          ["hidden", "checkbox", "radio"].includes(element.type)
        ) {
          return false;
        }
        const style = getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden") {
          return false;
        }
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        return rect.width < 44 || rect.height < 44;
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          label:
            element.getAttribute("aria-label") ||
            element.textContent?.trim().slice(0, 40) ||
            "",
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      });
  });

  expect(small).toEqual([]);
};

test.describe("mobile 390×844", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("editor, drawers, layout, and touch targets", async ({ page }) => {
    await page.goto("/sign-in");
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);

    await signUp(page, "Mobile Teacher");
    await createPaperFromTemplate(page);
    await editFirstQuestion(page, "Mobile edited question");

    const editorUrl = page.url();
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);

    await page
      .getByRole("button", { name: /Question bank|Bank/ })
      .first()
      .click();
    const bank = page.getByRole("dialog", { name: "Question bank" });
    await expect(bank).toBeVisible();
    expect(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"]')),
      ),
    ).toBe(true);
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
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();

    await page.goto("/blueprints");
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);

    await page.goto("/blueprints/new");
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);

    await page.goto("/sources");
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);

    await page.goto("/assignments/create");
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);

    await page.goto(editorUrl);
    await assertNoHorizontalOverflow(page);
    await assertTouchTargets(page);
  });
});
