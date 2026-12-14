// packages/ui/test/components/MessageField.test.tsx
//
// Tests for the MessageField.
//
// Tested:
// - MessageField
//
// What is covered:
// - the entry under its hidden label with its placeholder, the text it is given and the length cap
// - the send button: off while the trimmed text is empty or the field is disabled, sends when pressed, and the keyboard's send key sends the same way
// - a disabled field cannot be edited and sends nothing
//
// Run with: pnpm --filter @beatly/ui test -- MessageField
//
// SEE: packages/ui/src/components/MessageField.tsx

import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { MessageField } from "../../src/components/MessageField.tsx";

const element = (
  options: {
    value?: string;
    disabled?: boolean;
    onSend?: () => void;
    onChangeText?: () => void;
  } = {},
) => (
  <MessageField
    label="Your question"
    sendLabel="Send"
    placeholder="Ask"
    value={options.value ?? ""}
    onChangeText={options.onChangeText ?? jest.fn()}
    onSend={options.onSend ?? jest.fn()}
    maxLength={500}
    disabled={options.disabled ?? false}
  />
);

describe("MessageField", () => {
  it("draws the entry under its label with the placeholder and the length cap", async () => {
    await render(element({ value: "hi" }));
    const field = screen.getByLabelText("Your question");
    expect(field.props.placeholder).toBe("Ask");
    expect(field.props.maxLength).toBe(500);
    expect(field.props.value).toBe("hi");
  });

  it("reports the typed text", async () => {
    const onChangeText = jest.fn();
    await render(element({ onChangeText }));
    await fireEvent.changeText(screen.getByLabelText("Your question"), "hello");
    expect(onChangeText).toHaveBeenCalledWith("hello");
  });

  it("keeps the send button off while the trimmed text is empty", async () => {
    const onSend = jest.fn();
    await render(element({ value: "   ", onSend }));
    const button = screen.getByRole("button", { name: "Send" });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends from the button and from the keyboard's send key", async () => {
    const onSend = jest.fn();
    await render(element({ value: "play something", onSend }));
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it("sends nothing and cannot be edited while disabled", async () => {
    const onSend = jest.fn();
    await render(element({ value: "play something", onSend, disabled: true }));
    expect(screen.getByLabelText("Your question").props.editable).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    expect(onSend).not.toHaveBeenCalled();
  });
});
