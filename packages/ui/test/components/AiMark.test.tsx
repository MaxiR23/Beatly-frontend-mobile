// packages/ui/test/components/AiMark.test.tsx
//
// Tests for the AiMark.
//
// Tested:
// - AiMark
//
// What is covered:
// - the header size (layout.aiMark) and the row size (layout.aiRowBadge): a radius.sm square clipped at its corners on color.surface.control
// - the sparkle drawn through a mask, over a diagonal gradient of color.ai.mark, with no gradient behind the square
// - the overlay drawn inside the square, before the sparkle; the sparkle's animated style
// - hidden from assistive technology
//
// Run with: pnpm --filter @beatly/ui test -- AiMark
//
// SEE: packages/ui/src/components/AiMark.tsx

import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { processColor, View } from "react-native";

import { AiMark } from "../../src/components/AiMark.tsx";
import { color } from "../../src/tokens/color.ts";
import { radius } from "../../src/tokens/radius.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const hidden = { includeHiddenElements: true };

interface JsonNode {
  type: string;
  props: Record<string, unknown>;
  children: unknown;
}

function nodesOfType(tree: unknown, type: string): JsonNode[] {
  const found: JsonNode[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    if (typeof node !== "object" || node === null || !("type" in node)) return;
    const json = node as JsonNode;
    if (json.type === type) found.push(json);
    visit(json.children);
  };
  visit(tree);
  return found;
}

describe("AiMark", () => {
  it("draws the header square by default", async () => {
    await render(<AiMark />);
    expect(flatStyle(screen.getByTestId("ai-mark", hidden).props.style)).toMatchObject({
      width: layout.aiMark,
      height: layout.aiMark,
      borderRadius: radius.sm,
      overflow: "hidden",
      backgroundColor: color.surface.control,
    });
  });

  it("draws the row square at the row's size", async () => {
    await render(<AiMark size="row" />);
    expect(flatStyle(screen.getByTestId("ai-mark", hidden).props.style)).toMatchObject({
      width: layout.aiRowBadge,
      height: layout.aiRowBadge,
    });
  });

  it("draws the sparkle through a mask, over the mark's two gradient stops", async () => {
    await render(<AiMark />);
    const tree = screen.toJSON();
    const [masked] = nodesOfType(tree, "RNCMaskedView");
    const [maskElement, content] = (masked?.children ?? []) as JsonNode[];
    expect(JSON.stringify(maskElement)).toContain("lucide-sparkles");
    const [gradient] = nodesOfType(content, "RNSVGLinearGradient");
    expect(gradient?.props.gradient).toEqual(
      color.ai.mark.flatMap((stop, index) => [index, Number(processColor(stop)) | 0]),
    );
  });

  it("draws the overlay inside the square, before the sparkle", async () => {
    await render(<AiMark overlay={<View testID="overlay" />} />);
    const children = screen.getByTestId("ai-mark", hidden).children;
    expect(children).toHaveLength(2);
    expect((children[0] as { props: { testID?: string } }).props.testID).toBe("overlay");
    expect((children[1] as { props: { testID?: string } }).props.testID).toBe("ai-mark-sparkle");
  });

  it("passes the sparkle's animated style through", async () => {
    await render(<AiMark sparkleStyle={{ opacity: 0.5 }} />);
    expect(flatStyle(screen.getByTestId("ai-mark-sparkle", hidden).props.style).opacity).toBe(0.5);
  });

  it("hides from assistive technology", async () => {
    await render(<AiMark />);
    expect(screen.getByTestId("ai-mark", { includeHiddenElements: true }).props).toMatchObject({
      accessible: false,
      importantForAccessibility: "no-hide-descendants",
    });
  });
});
