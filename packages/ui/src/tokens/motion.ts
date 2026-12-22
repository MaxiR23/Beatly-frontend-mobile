// INFO: motion tokens: the duration scale, the easing of a surface entering and leaving the screen, the spring used app-wide, the critically damped one of a surface that must not pass its rest position, the opacity a pressed control drops to and the lighter one pressed content drops to, the scale a paused player cover drops to, the scale the player drops to behind the open sheet, the scale a control enters from, the detail play button's fade, shrink and scale-in durations, the now playing bars' fall, loop periods and static heights, the points the sheet handle rises in each bounce of its nudge, the thresholds of the vertical drag (the player's close, the sheet's open and close), the speed and rest of a scrolling title, the edge zone and speed of a reorder list's auto-scroll, the scroll each detail header layer takes to fade, the scale the hero cover shrinks to, the share of a fade the top bar leads by, the AI chat's words (and the longest their entrance takes), bubble growth, sent text, send button, card halo and leave, the AI working line's spinner, phrases and shine, the track menu's AI row first-time animation, the detail entry cascade's duration, stagger, offset, first row step and post-navigation delay, how long a brief notice stays, how long each onboarding phrase stays, the logo's lowest bar scale and each bar's period, and how long a picture loaded from the network fades in, and the AI history's row collapse, pinned row arrival, pin pop, title flash, undo window, snackbar entrance, drawn check, save spinner delay and selection bar.
export const motion = {
  duration: {
    fast: 150,
    base: 250,
    slow: 400,
    shimmer: 1200,
    // How long a brief notice stays.
    notice: 2500,
    // Milliseconds each phrase of the onboarding's building step stays before the next.
    phrase: 1800,
    // Milliseconds a picture loaded from the network fades in on Android only (Picture); iOS and a memory or disk hit draw at once.
    imageFade: 300,
  },
  // Cubic-bezier control points (x1, y1, x2, y2) of a surface entering and leaving the screen (the modal Sheet and its backdrop): the Material 3 emphasized decelerate and accelerate curves.
  easing: {
    enter: [0.05, 0.7, 0.1, 1],
    exit: [0.3, 0, 0.8, 0.15],
  },
  spring: {
    damping: 18,
    stiffness: 180,
  },
  // The spring of a surface that must reach rest without passing it (the player's sheet, the player's drag released early): critically damped, damping at least 2 x sqrt(stiffness).
  springSettle: {
    damping: 27,
    stiffness: 180,
  },
  pressOpacity: 0.7,
  // A pressed row or card of a song, an album, a playlist or an artist.
  pressOpacitySoft: 0.88,
  // Scale the player cover drops to while paused.
  pausedScale: 0.9,
  // Scale the player drops to behind the open sheet.
  behindSheetScale: 0.94,
  // Scale a control starts from when it enters (the detail play button becoming pause).
  enterScale: 0.8,
  // The detail play button's tap: the label fades, then the pill shrinks to the circle, then pause scales in (ms).
  playButton: {
    labelFade: 120,
    shrink: 340,
    scaleIn: 280,
  },
  // Points the sheet handle rises in the first and the second bounce of its nudge.
  handleNudge: { first: 9, second: 5 },
  marquee: {
    // Points per second a title that does not fit scrolls.
    speed: 30,
    // Milliseconds the title rests at each end.
    pause: 2000,
  },
  nowPlaying: {
    // Lowest a bar falls to, as a share of its height.
    minScale: 0.3,
    // Milliseconds each bar takes to rise or to fall; different, so the bars never move together.
    durations: [400, 550, 325],
    // Each bar's height while static under reduce motion.
    staticScales: [0.6, 1, 0.45],
  },
  logo: {
    // Lowest a logo bar falls to, as a share of its height.
    minScale: 0.3,
    // Milliseconds each logo bar takes to rise or to fall; different, so the bars never move together. A starting point to tune on a device.
    durations: [520, 380, 600, 440, 560],
  },
  dragToClose: {
    // Travel, in points, before a vertical drag is taken (the player's close, the sheet's open and close).
    slop: 8,
    // Share of the window height a released vertical drag must pass to commit.
    distanceShare: 0.25,
    // Speed, in points per millisecond, that commits a vertical drag on release.
    velocity: 0.5,
  },
  reorder: {
    // Points from the top or bottom of a reorder list where a held row starts the auto-scroll.
    edge: 64,
    // Points per second a reorder list auto-scrolls while a row is held at its edge.
    speed: 800,
  },
  detailCollapse: {
    // Points of scroll each layer of the detail header takes to fade (floating buttons, title, top bar).
    fade: 40,
    // Scale the detail hero cover shrinks to as it scrolls away.
    coverScale: 0.42,
    // Share of a fade the top bar starts before the title is fully under it.
    // Must stay <= 1: above 1 the bar and the floating buttons would both take touches at once.
    barLead: 0.5,
  },
  aiChat: {
    // Each word of a new AI answer: the start of one word to the next, and how long each fades. The whole entrance never takes longer than maxTotal ms: past that, the stagger shrinks to (maxTotal - duration) / (words - 1).
    words: { stagger: 45, duration: 350, maxTotal: 1500 },
    // Crece: the user's new bubble grows from its bottom right corner from this scale, over this duration, on this bezier.
    grow: { from: 0.6, duration: 350, easing: [0.2, 1.1, 0.4, 1] },
    // Points the sent text rises as it leaves the field (over motion.duration.fast, motion.easing.exit).
    textOut: 6,
    // Despega: the send button presses to scale over press ms (deepest at peakAt of it, motion.easing.enter); its arrow leaves upward travel points fading out by turnAt of motion.duration.slow and comes back from travel points below, on easing.
    launch: {
      scale: 0.88,
      press: 220,
      peakAt: 0.4,
      travel: 16,
      turnAt: 0.45,
      easing: [0.3, 0, 0.2, 1],
    },
    // Respira: the new playlist card's halo and focus border appear and fade once, after delay, over duration, peaking at peakAt, on easing.
    halo: { delay: 200, duration: 1800, peakAt: 0.4, easing: [0.42, 0, 0.58, 1] },
    // Milliseconds the conversation takes to leave on New conversation (rising motion.detailCascade.offset, motion.easing.exit).
    leave: 200,
  },
  // The AI's working line (AiWorking): the spinner's tick count and the period of one turn (it steps one tick every period / ticks ms), the opacity ramp of its ticks around the circle, how long each phrase stays before the next, and the shine: its duration, the band's width as a share of the line and the band's left edge travelling from `from` to `to` line widths.
  aiWorking: {
    ticks: 8,
    period: 800,
    tickOpacity: { from: 0.15, to: 1 },
    phrase: 1600,
    shine: { duration: 1800, bandShare: 0.6, from: -0.8, to: 1.2 },
  },
  // The first-time animation of the track menu's AI row (milliseconds from the sheet opening): the icon's pop (a bezier, scales and rotations in degrees at the progress shares in at), the badge's pulse ring (repeated, spreading by spread points), the shine band (an ease-in-out bezier, its width as a share of the badge, its skew in degrees, crossing from minus 1.5 to 2.5 of its own width), the three stars' twinkles (a delay each) and the row's fill rising to its peak at peakAt of its duration and settling to rest.
  aiIntro: {
    pop: {
      delay: 250,
      duration: 750,
      easing: [0.2, 0, 0, 1],
      scales: [0.3, 1.3, 0.9, 1],
      rotations: [-120, 18, -6, 0],
      at: [0, 0.55, 0.78, 1],
    },
    glow: { delay: 550, duration: 1000, repeat: 2, spread: 16 },
    shine: {
      delay: 850,
      duration: 900,
      easing: [0.42, 0, 0.58, 1],
      widthShare: 0.4,
      skew: -20,
      from: -1.5,
      to: 2.5,
    },
    stars: { delays: [600, 850, 1050], duration: 900, minScale: 0.2 },
    highlight: { delay: 300, duration: 1800, peakAt: 0.3 },
  },
  // The AI history: rows collapse (height and opacity to 0), a pinned row arrives in Fijadas, the pin pops, a renamed title flashes, the undo window, the snackbar enters, the check is drawn, the save spinner waits, the selection bar rises.
  aiHistory: {
    // Milliseconds rows take to collapse (motion.easing.exit).
    collapse: 350,
    // A pinned row arriving: from opacity 0 and offset points above, over duration (motion.easing.enter).
    arrive: { duration: 350, offset: 8 },
    // The pin icon pop: scales at the progress shares in at, over duration (motion.easing.enter).
    pinPop: { duration: 600, scales: [0, 1.5, 1], at: [0, 0.6, 1] },
    // Milliseconds a renamed title flashes once.
    flash: 1200,
    // Milliseconds a delete can be undone.
    undo: 4000,
    // The snackbar enters from offset points lower over duration.
    snackbar: { duration: 300, offset: 16 },
    // The drawn check of a saved name: duration and bezier.
    check: { duration: 350, easing: [0.3, 0, 0.2, 1] },
    // Milliseconds a save takes before its spinner appears.
    spinnerDelay: 300,
    // Milliseconds the selection bar takes to rise.
    bar: 350,
  },
  detailCascade: {
    // Milliseconds each block of a detail screen takes to enter (opacity 0 and offset lower, to rest).
    duration: 300,
    // Milliseconds between the starts of two consecutive blocks (hero, title, children, first rows, later rows).
    stagger: 60,
    // Points lower than its place a block starts from.
    offset: 12,
    // Rows that enter in the first row step; the rows drawn after them enter in the next.
    firstRows: 3,
    // Milliseconds the cascade waits when the content is ready at mount, so it starts after the navigation transition.
    // A fixed estimate of the native push, not tied to the transition's end; tune on device.
    navigationDelay: 350,
  },
} as const;
