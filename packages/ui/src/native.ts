// INFO: native-only entry of @beatly/ui, separate from ./index.ts because
// apps/mobile/app.config.ts evaluates the main barrel under Node, which
// cannot parse react-native's source. Anything that needs react-native
// (like StyleSheet.hairlineWidth) is exported from here instead, imported
// as `@beatly/ui/native`. See ARCHITECTURE.md and DESIGN.md.
import { StyleSheet } from "react-native";

import { border as baseBorder } from "./tokens/border.ts";

export const border = {
  ...baseBorder,
  hairline: StyleSheet.hairlineWidth,
} as const;

export { Text } from "./components/Text.tsx";
export { Button } from "./components/Button.tsx";
export { Card } from "./components/Card.tsx";
export { Link } from "./components/Link.tsx";
export { Input } from "./components/Input.tsx";
export { Icon, type IconName } from "./components/Icon.tsx";
export { LoadingState } from "./components/LoadingState.tsx";
export { EmptyState } from "./components/EmptyState.tsx";
export { ErrorState, type ErrorCause } from "./components/ErrorState.tsx";
export { StatusStrip } from "./components/StatusStrip.tsx";
export type { Tone } from "./components/tone.ts";
export { GlassSurface, isGlassAvailable } from "./components/GlassSurface.tsx";
export { isAndroidVariant } from "./components/platform.ts";
export { mixWithWhite } from "./components/mixWithWhite.ts";
export { aiCoverWash } from "./components/aiCoverWash.ts";
export {
  dockedTabBarHeight,
  FloatingTabBar,
  floatingTabBarClearance,
  floatingTabBarStackHeight,
} from "./components/FloatingTabBar.tsx";
export { SwitchRow } from "./components/SwitchRow.tsx";
export { TabHeader } from "./components/TabHeader.tsx";
export { Sheet } from "./components/Sheet.tsx";
export { Avatar } from "./components/Avatar.tsx";
export { AvatarRow } from "./components/AvatarRow.tsx";
export { ProfileSkeleton } from "./components/ProfileSkeleton.tsx";
export { RowSection, SectionTitle } from "./components/RowSection.tsx";
export { CarouselSkeleton } from "./components/CarouselSkeleton.tsx";
export { SkeletonBar } from "./components/Skeleton.tsx";
export { Carousel, type CarouselItem } from "./components/Carousel.tsx";
export { GenreRow } from "./components/GenreRow.tsx";
export { Badge } from "./components/Badge.tsx";
export { Chip } from "./components/Chip.tsx";
export { Cover, type AiCoverSpec } from "./components/Cover.tsx";
export { AiPlaylistCard } from "./components/AiPlaylistCard.tsx";
export { Picture, prefetchPicture, type PictureSource } from "./components/Picture.tsx";
export { GradientFill } from "./components/GradientFill.tsx";
export { AiMark } from "./components/AiMark.tsx";
export { AskAiRow } from "./components/AskAiRow.tsx";
export { AiCover } from "./components/AiCover.tsx";
export { DetailActions } from "./components/DetailActions.tsx";
export { IconButton } from "./components/IconButton.tsx";
export { MediaGrid, gridCardSize } from "./components/MediaGrid.tsx";
export { SearchBar } from "./components/SearchBar.tsx";
export { MediaRow } from "./components/MediaRow.tsx";
export { RecentRow } from "./components/RecentRow.tsx";
export { ColorFade } from "./components/ColorFade.tsx";
export {
  DetailScreen,
  type DetailBody,
  type DetailRow,
  type DetailToggle,
} from "./components/DetailScreen.tsx";
export { TrackRow } from "./components/TrackRow.tsx";
export { Marquee } from "./components/Marquee.tsx";
export { ErrorText } from "./components/ErrorText.tsx";
export { Notice } from "./components/Notice.tsx";
export { ActionRow } from "./components/ActionRow.tsx";
export { ChoiceRow } from "./components/ChoiceRow.tsx";
export { ChoiceTile } from "./components/ChoiceTile.tsx";
export {
  NativeMenu,
  isNativeMenuAvailable,
  type NativeMenuItem,
} from "./components/NativeMenu.tsx";
export { NativeEditList, isNativeEditListAvailable } from "./components/NativeEditList.tsx";
export type { EditListItem } from "./components/editList.ts";
export { ReorderList } from "./components/ReorderList.tsx";
export { MiniPlayer } from "./components/MiniPlayer.tsx";
export { SeekBar } from "./components/SeekBar.tsx";
export { VerticalDrag } from "./components/VerticalDrag.tsx";
export { DragToClose } from "./components/DragToClose.tsx";
export { PauseScale } from "./components/PauseScale.tsx";
export { NowPlayingBars } from "./components/NowPlayingBars.tsx";
export { BeatlyLogo } from "./components/BeatlyLogo.tsx";
export { PickGrid, pickTileSize, type PickRow, type PickTileItem } from "./components/PickGrid.tsx";
export { AiWorking } from "./components/AiWorking.tsx";
export { PhraseCycle } from "./components/PhraseCycle.tsx";
export { Cascade } from "./components/Cascade.tsx";
export { LeaveUp } from "./components/LeaveUp.tsx";
export { WordReveal } from "./components/WordReveal.tsx";
export { PlayButton, type PlayButtonState } from "./components/PlayButton.tsx";
export { PullUpSheet } from "./components/PullUpSheet.tsx";
export { RisingPanel } from "./components/RisingPanel.tsx";
export { ChatBubble } from "./components/ChatBubble.tsx";
export { SuggestionRow } from "./components/SuggestionRow.tsx";
export { MessageField } from "./components/MessageField.tsx";
export { SegmentedControl } from "./components/SegmentedControl.tsx";
export { TickSpinner } from "./components/TickSpinner.tsx";
export { SlidePanel } from "./components/SlidePanel.tsx";
export { Collapse } from "./components/Collapse.tsx";
export { ConversationRow } from "./components/ConversationRow.tsx";
export { Snackbar } from "./components/Snackbar.tsx";
export { SaveButton } from "./components/SaveButton.tsx";
export { ActionBar } from "./components/ActionBar.tsx";
export { LiveTitle } from "./components/LiveTitle.tsx";
