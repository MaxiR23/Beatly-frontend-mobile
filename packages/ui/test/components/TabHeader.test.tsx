// packages/ui/test/components/TabHeader.test.tsx
//
// Tests for the header of a tab screen.
//
// Tested:
// - TabHeader
//
// What is covered:
// - the same height, centered, with and without a title and with a control-height button
// - the buttons at the end, spacing.xs apart, with no title too
// - the title in the title variant
// - on iOS the row lifted to layout.statusBarContent, at most layout.statusBarLiftMax, with spacing.xs under it, none of both when there is nothing to lift
// - on Android no lift and no space under the row with any inset
//
// Run with: pnpm --filter @beatly/ui test -- TabHeader
//
// SEE: packages/ui/src/components/TabHeader.tsx

import { afterEach, describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Platform, View } from "react-native";

import { TabHeader } from "../../src/components/TabHeader.tsx";
import { layout, spacing } from "../../src/tokens/spacing.ts";
import { typography } from "../../src/tokens/typography.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const style = (testID: string) => flatStyle(screen.getByTestId(testID).props.style);

const avatar = <View />;
const button = <View style={{ width: layout.controlHeight, height: layout.controlHeight }} />;

describe("TabHeader", () => {
  afterEach(() => {
    Platform.OS = "ios";
  });

  it.each([
    [68, -18],
    [62, -18],
    [59, -15],
    [47, -3],
  ])("on iOS with a %d inset lifts the row and leaves space under it", async (inset, marginTop) => {
    await render(<TabHeader topInset={inset}>{avatar}</TabHeader>);
    expect(style("tab-header")).toMatchObject({ marginTop, marginBottom: spacing.xs });
  });

  it.each([44, 20])(
    "on iOS with a %d inset neither lifts nor adds space under it",
    async (inset) => {
      await render(<TabHeader topInset={inset}>{avatar}</TabHeader>);
      expect(style("tab-header").marginTop).toBeUndefined();
      expect(style("tab-header").marginBottom).toBeUndefined();
    },
  );

  it.each([68, 62, 59, 47, 44, 20])(
    "on Android with a %d inset does not move the row",
    async (inset) => {
      Platform.OS = "android";
      await render(<TabHeader topInset={inset}>{avatar}</TabHeader>);
      expect(style("tab-header").marginTop).toBeUndefined();
      expect(style("tab-header").marginBottom).toBeUndefined();
    },
  );

  it.each([
    [
      "no title",
      <TabHeader topInset={62} key="bare">
        {avatar}
      </TabHeader>,
    ],
    [
      "a title",
      <TabHeader topInset={62} key="title" title="Explore">
        {avatar}
      </TabHeader>,
    ],
    [
      "a control-height button",
      <TabHeader topInset={62} key="button" title="Library">
        {button}
        {avatar}
      </TabHeader>,
    ],
  ])("keeps the same height with %s", async (_name, header) => {
    await render(header);
    expect(style("tab-header")).toMatchObject({
      height: layout.controlHeight,
      alignItems: "center",
    });
  });

  it("draws the buttons at the end, spacing.xs apart, with no title too", async () => {
    await render(<TabHeader topInset={62}>{avatar}</TabHeader>);
    expect(style("tab-header-end")).toMatchObject({ marginLeft: "auto", gap: spacing.xs });
  });

  it("draws the title in the title variant", async () => {
    await render(
      <TabHeader topInset={62} title="Explore">
        {avatar}
      </TabHeader>,
    );
    expect(flatStyle(screen.getByText("Explore").props.style).fontSize).toBe(
      typography.title.fontSize,
    );
  });
});
