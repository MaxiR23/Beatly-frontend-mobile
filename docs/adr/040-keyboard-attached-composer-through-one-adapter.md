# 040. The keyboard-attached composer through one adapter

## Context

Issue 201: on a phone the AI chat's field left a gap above the keyboard, moved out of sync with the keyboard's animation and its text shifted while typing. React Native's `KeyboardAvoidingView` lifts the layout on the JS thread after the keyboard event, which is both the gap and the lag. The keyboard library needs Reanimated, which PR 38 had taken out of the repo: on SDK 57 its JS version was ahead of what Expo Go shipped natively (PR 18 recorded the conflict with the worklets runtime), and the two check that the JS and native versions match.

## Decision

- `react-native-keyboard-controller`, `react-native-reanimated` and `react-native-worklets` are installed at the versions Expo SDK 58 bundles (1.22.7, 4.7.1 and 0.13.0), with `npx expo install`, and `npx expo install --check` keeps them there.
- Only `apps/mobile/src/adapters/keyboard.ts` imports the keyboard library. Lint keeps it inside `apps/mobile/src/adapters/`, as every other adapter library; the single file is the convention. Reanimated and worklets are only its peers: nothing imports them, and ADR 039 stands, motion uses `Animated`.
- The provider is mounted once at the root. The AI chat's composer is a `KeyboardStickyView` and its list a `KeyboardChatScrollView`, so both follow the keyboard frame by frame with each system's own animation; the hint is hidden from `keyboardWillShow` and back from `keyboardWillHide`, never animated by us.
- Rejected: React Native's `KeyboardAvoidingView` (the gap and the lag above); the library's own `KeyboardAvoidingView` (it lifts the whole column, the inset and the hint included); importing Reanimated for our own motion.

## Consequences

- A native dev build must be rebuilt to include the two new native modules; Expo Go needs nothing.
- Every SDK upgrade rechecks the three versions with `npx expo install --check`.
- The provider is app-wide, and on Android it takes over the window's insets handling.
