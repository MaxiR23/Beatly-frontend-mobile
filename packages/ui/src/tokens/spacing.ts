// INFO: spacing tokens, a multiples-of-four scale (and an explicit zero), plus the layout
// constants (gutter, gap, hitSlop, control height, the status bar's content height, field height (iOS and Android), text area height, and the carousel card,
// avatar, creator mark and its gap, profile avatar, tab item, chip (and the Android chip), the Android tab indicator, the status strip's height, the Android switch's track and thumb sizes, genre bar, row cover (and the Android track menu header cover), the Android action row height, detail hero cover, the detail hero wash's extension, the fade where a list passes under a fixed element,
// track-number column, the choice row of a picker sheet, the AI chat's mark, the AI working spinner's ticks, the track menu's AI row badge and stars, the AI history row's icon box, suggestion tag column and bubble width, now playing bar width, large and medium play button, the detail play pill's width, the side buttons' stacking value, seek bar and sheet handle sizes (iOS and Android) and the Android modal sheet handle zone and width, and the skeleton bar widths, row count and card count, the seed photo of a recommendation section, the logo's bar geometry and the side of a welcome photo, the narrow icon button's width and the player's side inset).
export const spacing = {
  // An explicit zero gap where a native container would otherwise apply a system default.
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const layout = {
  gutter: 16,
  gap: 12,
  hitSlop: 8,
  controlHeight: 48,
  // Height the status bar's clock and battery need from the window's top: on iOS the tab header starts there, inside the top safe area.
  statusBarContent: 44,
  // Most the tab header moves up into the top safe area on iOS: the lift checked on a phone with a 62-point inset.
  statusBarLiftMax: 18,
  // Height of a single-line text field (Input, MessageField, SearchBar) on iOS, and on Android; buttons keep controlHeight.
  fieldHeight: 44,
  fieldHeightAndroid: 48,
  // Minimum height of a choice row in a picker sheet (the AI and the model).
  choiceRowHeight: 60,
  // Width of a narrow icon button: the Android mini player's play and next; its height stays controlHeight.
  iconButtonNarrow: 40,
  // Side inset of the player's titles, seek bar, controls and its error and empty states.
  playerInset: 28,
  // Height of an ActionRow on Android (Material 3 one-line list item).
  actionRowHeightAndroid: 56,
  // Minimum height of a multiline form field.
  textAreaHeight: 120,
  carouselCard: 140,
  avatar: 36,
  // Side of the round seed photo in the header of a seed recommendation section.
  seedAvatar: 48,
  // Side of the leading mark (avatar or brand mark) of a detail creator line.
  creatorMark: 20,
  // Space between the creator mark and the creator's name.
  creatorGap: 4,
  // Side of the large avatar of the profile screen.
  profileAvatar: 96,
  chipHeight: 36,
  // Height of a filter chip on Android (Material 3 filter chip).
  chipHeightAndroid: 32,
  // Height of the active indicator under the selected tab on Android (Material 3 primary tabs).
  tabIndicatorHeightAndroid: 3,
  // Height of the status strip above the mini player or the tab bar (offline, a failed track).
  statusStripHeight: 32,
  // Width of the Android switch track (Material 3 switch).
  switchTrackWidthAndroid: 52,
  // Height of the Android switch track (Material 3 switch).
  switchTrackHeightAndroid: 32,
  // Side of the Android switch thumb when off (Material 3 switch).
  switchThumbOffAndroid: 16,
  // Side of the Android switch thumb when on (Material 3 switch).
  switchThumbOnAndroid: 24,
  // Side of the Android switch thumb while pressed (Material 3 switch).
  switchThumbPressedAndroid: 28,
  // Side of the AI's mark in the chat header.
  aiMark: 26,
  // Side of the badge of the track menu's AI row, and the three twinkling stars around it (side and offset from the badge's edges; negative reaches outside).
  aiRowBadge: 32,
  // Side of the icon box that leads a conversation row of the AI history.
  rowIconBox: 36,
  aiStars: [
    { size: 10, top: -6, right: -6 },
    { size: 8, bottom: -5, left: -6 },
    { size: 7, top: -4, left: -8 },
  ],
  // The working spinner's eight ticks in the units of its square (drawn at icon.size.sm): the side, each tick's width (round caps add half of it at each end), and where its line starts and ends from the top.
  aiTicks: { units: 24, width: 2.2, from: 2.5, to: 7 },
  // Minimum width of the tag column of a chat suggestion, so the labels line up.
  aiTag: 64,
  // Widest the user's chat bubble gets, as a share of the list's width.
  bubbleShare: { user: 0.8 },
  // Side of the cover on an AI playlist's result card in the chat.
  aiResultCover: 132,
  // Height of a mood tile of the AI session feedback sheet (ChoiceTile).
  moodTile: 84,
  genreBarWidth: 6,
  genreBarHeight: 28,
  rowCover: 40,
  // Side of the track cover in the Android track menu sheet's header.
  rowCoverMenu: 48,
  rowCoverMedium: 56,
  rowCoverLarge: 64,
  heroCover: 240,
  // Width:height ratio of the full-width detail image hero.
  heroImageRatio: 1,
  // Most of the window height, as a share, the detail image hero may take.
  heroImageMaxHeightShare: 0.5,
  // How far the detail hero's wash reaches below the hero's bottom edge: past the title and the info, so they sit on the base surface (the contrast test pins it).
  heroWashExtension: 112,
  // Height of the fade where a scrolling list passes under a fixed element: the AI chat list's top edge (under the now playing card or the header) and the Android tab dock's fade zone.
  listEdgeFade: 24,
  trackNumber: 24,
  // Width of one bar of the now playing indicator.
  nowPlayingBarWidth: 3,
  // The brand logo's geometry in the units of its square: its side, the bar width (round caps add half of it at each end), the distance between bar centers and each bar's line length.
  logoBars: { units: 100, width: 6, pitch: 15, lengths: [4, 36, 60, 28, 4] },
  // Side of each overlapped round photo of the onboarding welcome.
  welcomePhoto: 72,
  // Side of the large play or pause button of the player.
  playButton: 72,
  // Side of the detail play button's circle and height of its idle pill.
  playButtonMedium: 56,
  // Width of the detail play button's idle pill.
  playButtonPill: 164,
  // Stacking value of the detail action row's side buttons, above the play button's slot so their taps win where they slide over it.
  sideButtonStack: 1,
  // Height of the seek bar track, and the side of its thumb.
  seekTrack: 6,
  seekThumb: 14,
  // Width and height of the sheet handle bar.
  handleWidth: 36,
  handleHeight: 4,
  // Width and height of the sheet handle bar on Android.
  handleWidthAndroid: 48,
  handleHeightAndroid: 5,
  // Height of the handle zone (the drag zone) at the top of the Android modal sheet.
  modalHandleZoneAndroid: 36,
  // Width of the Android modal sheet's drag handle (Material 3).
  modalHandleWidthAndroid: 32,
  // Widths of a skeleton's placeholder bars, as a share of their row.
  skeletonBar: { title: "70%", meta: "45%", rowTitle: "60%", rowMeta: "35%" },
  // How many placeholder track rows a detail skeleton draws, on first load and under the list while its next page loads.
  skeletonRows: 6,
  // How many placeholder cards a carousel skeleton draws.
  skeletonCards: 3,
} as const;
