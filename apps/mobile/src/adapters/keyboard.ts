// INFO: the only importer of react-native-keyboard-controller (ADR 040): the provider mounted once at the root, the view that keeps the AI chat's composer on the keyboard, the chat list that lifts its content with it, and whether the keyboard is open or opening (true from keyboardWillShow, false from keyboardWillHide, on both platforms).
import { useEffect, useState } from "react";
import { KeyboardController, KeyboardEvents } from "react-native-keyboard-controller";

export {
  KeyboardChatScrollView,
  KeyboardProvider,
  KeyboardStickyView,
  type KeyboardChatScrollViewRef,
} from "react-native-keyboard-controller";

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => KeyboardController.isVisible());
  useEffect(() => {
    const show = KeyboardEvents.addListener("keyboardWillShow", () => {
      setOpen(true);
    });
    const hide = KeyboardEvents.addListener("keyboardWillHide", () => {
      setOpen(false);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}
