// Built with Antigravity IDE
import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/** Runs axe with every WCAG 2.0, 2.1 and 2.2 A and AA rule and expects zero violations. */
export async function scanAxe(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page: page as unknown as AxePage })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
    .analyze();
  expect(
    violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
    label,
  ).toEqual([]);
}
