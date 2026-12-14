// packages/ui/test/components/Link.test.tsx
//
// Tests for the Link.
//
// Tested:
// - Link
//
// What is covered:
// - the label as a link that fires onPress, in the primary tone or the one passed
//
// Run with: pnpm --filter @beatly/ui test -- Link
//
// SEE: packages/ui/src/components/Link.tsx

import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { Link } from "../../src/components/Link.tsx";
import { color } from "../../src/tokens/color.ts";

describe("Link", () => {
  it("fires onPress and is primary by default", async () => {
    const onPress = jest.fn();
    await render(<Link label="Help" onPress={onPress} />);
    await fireEvent.press(screen.getByRole("link", { name: "Help" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Help")).toHaveStyle({ color: color.text.primary });
  });

  it("takes the tone the caller passes", async () => {
    await render(<Link label="Help" onPress={jest.fn()} tone="secondary" />);
    expect(screen.getByText("Help")).toHaveStyle({ color: color.text.secondary });
  });
});
