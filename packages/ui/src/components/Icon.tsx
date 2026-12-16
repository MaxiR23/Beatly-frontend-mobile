// INFO: the only importer of lucide-react-native. Named imports only, to
// keep the bundle small; the glyph set grows by one entry per screen that
// needs an icon; back and more draw the Material 3 glyph on Android (ADR 027).
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Clock,
  Compass,
  Ellipsis,
  EllipsisVertical,
  Eye,
  EyeOff,
  Flag,
  Frown,
  GripVertical,
  Heart,
  House,
  Inbox,
  Info,
  Library,
  ListMusic,
  Lock,
  Mail,
  Meh,
  Music,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Smile,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash,
  TriangleAlert,
  User,
  WifiOff,
  X,
} from "lucide-react-native";

import { icon } from "../tokens/icon.ts";
import { isAndroidVariant } from "./platform.ts";
import { toneColor, type Tone } from "./tone.ts";

const glyphs = {
  arrowUp: ArrowUp,
  alert: TriangleAlert,
  check: Check,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,
  circleCheck: CircleCheck,
  circleHelp: CircleHelp,
  clock: Clock,
  compass: Compass,
  eye: Eye,
  eyeOff: EyeOff,
  flag: Flag,
  frown: Frown,
  gripVertical: GripVertical,
  heart: Heart,
  house: House,
  inbox: Inbox,
  info: Info,
  library: Library,
  listMusic: ListMusic,
  lock: Lock,
  mail: Mail,
  meh: Meh,
  music: Music,
  pause: Pause,
  pencil: Pencil,
  pin: Pin,
  play: Play,
  plus: Plus,
  repeat1: Repeat1,
  search: Search,
  settings: Settings,
  shuffle: Shuffle,
  skipBack: SkipBack,
  skipForward: SkipForward,
  smile: Smile,
  sparkles: Sparkles,
  star: Star,
  thumbsDown: ThumbsDown,
  thumbsUp: ThumbsUp,
  trash: Trash,
  user: User,
  wifiOff: WifiOff,
  x: X,
} as const;

// The action glyphs follow the platform (ADR 027): Material 3's arrow_back and more_vert on Android, today's chevron and ellipsis on iOS.
const platformGlyphs = {
  back: { ios: ChevronLeft, android: ArrowLeft },
  more: { ios: Ellipsis, android: EllipsisVertical },
} as const;

type PlatformGlyphName = keyof typeof platformGlyphs;

export type IconName = keyof typeof glyphs | PlatformGlyphName;

function isPlatformGlyph(name: IconName): name is PlatformGlyphName {
  return Object.hasOwn(platformGlyphs, name);
}

interface IconProps {
  name: IconName;
  size?: keyof typeof icon.size;
  tone?: Tone;
  filled?: boolean | undefined;
}

export function Icon({ name, size = "md", tone = "primary", filled }: IconProps) {
  const Glyph = isPlatformGlyph(name)
    ? platformGlyphs[name][isAndroidVariant() ? "android" : "ios"]
    : glyphs[name];
  return (
    <Glyph
      size={icon.size[size]}
      strokeWidth={icon.stroke}
      color={toneColor[tone]}
      fill={filled === true ? toneColor[tone] : "none"}
      accessible={false}
    />
  );
}
