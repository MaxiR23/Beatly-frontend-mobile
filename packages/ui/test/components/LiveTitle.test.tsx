// packages/ui/test/components/LiveTitle.test.tsx
//
// Tests for the LiveTitle.
//
// Tested:
// - LiveTitle
//
// What is covered:
// - the title drawn in one line inside a polite live region
// - iOS announces it when it appears and when it changes, not on a render with the same text; Android does not call the announcement
//
// Run with: pnpm --filter @beatly/ui test -- LiveTitle
//
// SEE: packages/ui/src/components/LiveTitle.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import { LiveTitle } from "../../src/components/LiveTitle.tsx";

const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

afterEach(() => {
  Platform.OS = "ios";
  announce.mockClear();
});

describe("LiveTitle", () => {
  it("draws the title in a polite live region", async () => {
    await render(<LiveTitle text="Conversations" />);
    expect(screen.getByText("Conversations").props.numberOfLines).toBe(1);
    expect(screen.getByTestId("live-title").props.accessibilityLiveRegion).toBe("polite");
  });

  it("announces on iOS when it appears and when it changes, not on the same text", async () => {
    const { rerender } = await render(<LiveTitle text="Select" />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith("Select");
    await rerender(<LiveTitle text="Select" />);
    expect(announce).toHaveBeenCalledTimes(1);
    await rerender(<LiveTitle text="2 selected" />);
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith("2 selected");
  });

  it("does not call the announcement on Android", async () => {
    Platform.OS = "android";
    await render(<LiveTitle text="Select" />);
    expect(announce).not.toHaveBeenCalled();
  });
});
