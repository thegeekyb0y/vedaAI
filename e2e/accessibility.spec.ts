import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createPaperFromTemplate, signUp } from "./helpers";

const assertNoA11yViolations = async (page: Page, label: string) => {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      html: node.html,
      summary: node.failureSummary,
    })),
  }));

  expect(
    violations,
    `${label} accessibility violations:\n${JSON.stringify(violations, null, 2)}`,
  ).toEqual([]);
};

test("axe-core WCAG 2.1 AA: sign-in, blueprints, create, editor", async ({
  page,
}) => {
  await page.goto("/sign-in");
  await assertNoA11yViolations(page, "sign-in");

  await signUp(page, "Axe Teacher");

  await page.goto("/blueprints");
  await assertNoA11yViolations(page, "blueprints");

  await page.goto("/sources");
  await assertNoA11yViolations(page, "sources");

  await page.goto("/assignments/create");
  await assertNoA11yViolations(page, "assignments/create");

  await createPaperFromTemplate(page);
  await assertNoA11yViolations(page, "assignments/[id]");
});
