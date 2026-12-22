// INFO: the base of every detail screen (album, playlist, artist): floating
// back and optional more buttons over a hero and a title. The hero is
// either a centered cover over a wash or a full-width image with the title
// over it. Four bodies: loading skeleton, error with retry, unavailable,
// ready. The cover is a mosaic, an image (the full-width one at the tier of the window width, over its medium tier while it loads), an accent tile or the placeholder;
// the ready body is a list: the hero, the title and the children on top,
// optional rows under them paged by onEndReached two screens before the end, with skeleton rows under them while the next page loads, and an optional slot after them. In the ready body the scroll drives, on the native driver, the cover's shrink to motion.detailCollapse.coverScale and fade, the floating buttons' fade, the title's fade and a top bar's fade in (the bar's title centered on iOS and from the start, right after the back, on Android), over ranges derived from the measured hero and title heights; on Android the floating back, more and toggle are the only buttons: they stay in place at every offset, always take touches and are drawn above the bar, only their circles fading, and the bar keeps an empty slot under each; the bar takes touches only once collapsed; on iOS the floating back never fades and always takes touches, drawn above a strip with no back of its own, reaching from the top edge to spacing.sm past spacing.xs under the back's bottom edge (topInset + spacing.xs + layout.controlHeight + spacing.xs + spacing.sm), with no background: the dominant color (the base surface without one), fading in over motion.duration.base when it arrives after mount (ColorFade) and at once under reduce motion, and a light base-surface shade over it, both fading to transparent at its bottom edge, and under them, outside the strip's fading parent, a blur of the content (blur.detailStrip) masked opaque to 55% of the strip's height and transparent at its bottom edge, the mask fading in with the strip, mounted once the ranges are measured and visible only through the mask's opacity (0 at the top), and only the floating more and the bar's more hand the touches over; under reduce motion the cover does not scale. In the ready body the content enters once per mount in a top-down cascade on the native driver: the hero, the title, the children (then the optional action row spacing.lg under them and spacing.sm above the first row, then the optional empty state while there are no rows), the first motion.detailCascade.firstRows rows and the later rows drawn with them, with the slot after the rows in that same last step, each from opacity 0 and motion.detailCascade.offset lower, in motion.detailCascade.duration, motion.detailCascade.stagger apart, in wrappers separate from the collapse's layers. It starts at once when the body becomes ready, after motion.detailCascade.navigationDelay when it was ready at mount. Rows drawn later and the floating buttons never animate. Under reduce motion, or when it turns on mid-way, everything is at rest. An optional trailing toggle (a glyph outlined or filled when selected, instead of more) pops from motion.enterScale back to full size with the one spring on a tap, not under reduce motion; it is pinned like the back on both platforms, its circle fading with the others on Android. The hero wash is the dominant color over the base surface at color.gradient.detailHero, from the hero's top to layout.heroWashExtension below its bottom edge, scrolling with the content.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import { blur } from "../tokens/blur.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { AlphaMask } from "./AlphaMask.tsx";
import { BlurFill } from "./BlurFill.tsx";
import { ColorFade } from "./ColorFade.tsx";
import { Cover, type AiCoverSpec } from "./Cover.tsx";
import { collapsePhase, collapseRanges, type CollapsePhase } from "./detailCollapse.ts";
import { DetailSkeleton, SkeletonRow } from "./DetailSkeleton.tsx";
import { EmptyState } from "./EmptyState.tsx";
import { ErrorState, type ErrorCause } from "./ErrorState.tsx";
import { GlassSurface } from "./GlassSurface.tsx";
import { GradientFill } from "./GradientFill.tsx";
import type { IconName } from "./Icon.tsx";
import { IconButton } from "./IconButton.tsx";
import { imageUri, type ImageTiers } from "./imageTier.ts";
import { Picture } from "./Picture.tsx";
import { isAndroidVariant } from "./platform.ts";
import { Text } from "./Text.tsx";

// How far from the end, in visible lengths, the list asks for its next page: two screens before it.
const END_REACHED_THRESHOLD = 2;

export interface DetailRow {
  key: string;
  element: ReactNode;
}

export type DetailBody =
  | { kind: "loading"; label: string; hero?: "cover" | "image" | undefined }
  | {
      kind: "error";
      cause: ErrorCause;
      title: string;
      message: string;
      retryLabel: string;
      onRetry: () => void;
    }
  | { kind: "unavailable"; message: string }
  | {
      kind: "ready";
      hero?: "cover" | "image" | undefined;
      title: string;
      cover: {
        images: readonly ImageTiers[];
        icon?: IconName | undefined;
        // An AI playlist's cover, drawn instead of the images; its entrance plays when animate is true.
        aiCover?: AiCoverSpec | undefined;
      };
      washColor: string | null;
      children: ReactNode;
      // The action row (DetailActions): drawn spacing.lg under the children and spacing.sm above the first row; the screen puts no padding or margin around it.
      actions?: ReactNode;
      // Drawn under the actions while there are no rows (the screen's empty state).
      empty?: ReactNode;
      rows?: readonly DetailRow[];
      onEndReached?: (() => void) | undefined;
      // Present while the next page loads: skeleton rows under the rows, announced by the label.
      loadingMore?: { label: string } | undefined;
      // Drawn after the rows (and after the next-page skeleton), entering with the later rows.
      afterRows?: ReactNode | undefined;
    };

export interface DetailToggle {
  icon: IconName;
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}

// The trailing action: a more button or a toggle, never both.
type DetailTrailing =
  | { more?: { label: string; onPress: () => void }; toggle?: never }
  | { more?: never; toggle?: DetailToggle };

type DetailScreenProps = DetailTrailing & {
  body: DetailBody;
  backLabel: string;
  onBack: () => void;
  topInset: number;
  // The space the content leaves at its bottom; the screen passes floatingTabBarClearance.
  bottomInset: number;
  testID?: string;
  reduceMotion: boolean;
};

export function DetailScreen({
  body,
  backLabel,
  onBack,
  more,
  toggle,
  topInset,
  bottomInset,
  testID,
  reduceMotion,
}: DetailScreenProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const heroMaxHeight = { maxHeight: windowHeight * layout.heroImageMaxHeightShare };
  const buttonsPosition = { top: topInset + spacing.xs };
  const belowButtons = { paddingTop: topInset + layout.controlHeight };

  const [scrollY] = useState(() => new Animated.Value(0));
  const [heroHeight, setHeroHeight] = useState<number | null>(null);
  const [titleHeight, setTitleHeight] = useState<number | null>(null);
  const [phase, setPhase] = useState<CollapsePhase>("expanded");
  const phaseRef = useRef<CollapsePhase>("expanded");
  const lastOffset = useRef(0);

  const ranges =
    body.kind === "ready"
      ? collapseRanges({ hero: body.hero ?? "cover", heroHeight, titleHeight, topInset })
      : null;
  const latest = useRef(ranges);

  // The entry cascade: one value per step (hero, title, children, the first rows, the later rows, which also drive the slot after the rows), 0 to 1, on the native driver; at 1 from the start under reduce motion.
  const [cascade] = useState(() => {
    const from = reduceMotion ? 1 : 0;
    return {
      hero: new Animated.Value(from),
      title: new Animated.Value(from),
      children: new Animated.Value(from),
      firstRows: new Animated.Value(from),
      laterRows: new Animated.Value(from),
    };
  });
  // Ready at the first render (cached data): the cascade waits for the navigation transition.
  const readyAtMount = useRef(body.kind === "ready");
  const cascaded = useRef(false);
  const cascadeRuns = useRef<Animated.CompositeAnimation[]>([]);

  useEffect(() => {
    const steps = [
      cascade.hero,
      cascade.title,
      cascade.children,
      cascade.firstRows,
      cascade.laterRows,
    ];
    if (reduceMotion) {
      // A live change to reduce motion (its read answers after the first render) stops a cascade under way and parks every block at rest.
      for (const run of cascadeRuns.current) run.stop();
      cascadeRuns.current = [];
      cascaded.current = true;
      for (const step of steps) step.setValue(1);
      return;
    }
    if (body.kind !== "ready" || cascaded.current) return;
    cascaded.current = true;
    const start = readyAtMount.current ? motion.detailCascade.navigationDelay : 0;
    cascadeRuns.current = steps.map((value, step) =>
      Animated.timing(value, {
        toValue: 1,
        duration: motion.detailCascade.duration,
        delay: start + step * motion.detailCascade.stagger,
        useNativeDriver: true,
      }),
    );
    for (const run of cascadeRuns.current) run.start();
  }, [body.kind, reduceMotion, cascade]);

  useEffect(
    () => () => {
      for (const run of cascadeRuns.current) run.stop();
    },
    [],
  );

  const entering = (value: Animated.Value) => ({
    opacity: value,
    transform: [
      {
        translateY: value.interpolate({
          inputRange: [0, 1],
          outputRange: [motion.detailCascade.offset, 0],
        }),
      },
    ],
  });

  useEffect(() => {
    latest.current = ranges;
    const next = collapsePhase(lastOffset.current, ranges);
    if (next !== phaseRef.current) {
      phaseRef.current = next;
      setPhase(next);
    }
  });

  const [onScroll] = useState(() =>
    Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
      useNativeDriver: true,
      listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const y = event.nativeEvent.contentOffset.y;
        lastOffset.current = y;
        const next = collapsePhase(y, latest.current);
        if (next !== phaseRef.current) {
          phaseRef.current = next;
          setPhase(next);
        }
      },
    }),
  );

  useEffect(() => {
    if (body.kind === "ready") return;
    scrollY.setValue(0);
    lastOffset.current = 0;
    phaseRef.current = "expanded";
    setPhase("expanded");
    setHeroHeight(null);
    setTitleHeight(null);
  }, [body.kind, scrollY]);

  const clamp = { extrapolate: "clamp" } as const;
  const coverOpacity = ranges
    ? scrollY.interpolate({ inputRange: [...ranges.cover], outputRange: [1, 0], ...clamp })
    : null;
  const coverScale =
    ranges && !reduceMotion
      ? scrollY.interpolate({
          inputRange: [...ranges.cover],
          outputRange: [1, motion.detailCollapse.coverScale],
          ...clamp,
        })
      : null;
  const buttonsOpacity = ranges
    ? scrollY.interpolate({ inputRange: [...ranges.buttons], outputRange: [1, 0], ...clamp })
    : null;
  const titleOpacity = ranges
    ? scrollY.interpolate({ inputRange: [...ranges.title], outputRange: [1, 0], ...clamp })
    : null;
  const barOpacity = ranges
    ? scrollY.interpolate({ inputRange: [...ranges.bar], outputRange: [0, 1], ...clamp })
    : null;
  const floatingActive = ranges === null || phase === "expanded";
  const barActive = ranges !== null && phase === "collapsed";
  // The floating back stays fixed over the bar on both platforms; on iOS the floating more follows the phase, on Android only the circles fade.
  const ios = !isAndroidVariant();
  // The bar ends spacing.xs under the back, plus spacing.sm of fade on the iOS strip, so the button sits inside it; the row shares the button's vertical center.
  const barHeight =
    topInset + spacing.xs + layout.controlHeight + spacing.xs + (ios ? spacing.sm : 0);
  const barPaddingTop = topInset + spacing.xs;

  // The toggle's tap pop: it starts at motion.enterScale and springs back to full size; at rest under reduce motion.
  const [pop] = useState(() => new Animated.Value(1));
  const pressToggle = () => {
    if (!toggle) return;
    if (reduceMotion) {
      pop.setValue(1);
    } else {
      pop.setValue(motion.enterScale);
      Animated.spring(pop, {
        toValue: 1,
        damping: motion.spring.damping,
        stiffness: motion.spring.stiffness,
        useNativeDriver: true,
      }).start();
    }
    toggle.onPress();
  };
  const toggleButton = toggle ? (
    <Animated.View testID="detail-toggle-pop" style={{ transform: [{ scale: pop }] }}>
      <IconButton
        icon={toggle.icon}
        filled={toggle.selected}
        selected={toggle.selected}
        disabled={toggle.disabled}
        accessibilityLabel={toggle.label}
        onPress={pressToggle}
      />
    </Animated.View>
  ) : null;

  // A floating button on its circle. On Android the circle is a layer behind the button, so it fades alone; collapsable keeps the layer's elevation from lifting the circle over the button.
  const circled = (id: string, button: ReactNode) =>
    ios ? (
      <GlassSurface variant="circle">{button}</GlassSurface>
    ) : (
      <View>
        <Animated.View
          testID={id}
          collapsable={false}
          pointerEvents="none"
          style={[styles.circleLayer, buttonsOpacity ? { opacity: buttonsOpacity } : null]}
        >
          <GlassSurface variant="circle">{null}</GlassSurface>
        </Animated.View>
        {button}
      </View>
    );

  const measureHero = (event: LayoutChangeEvent) => {
    setHeroHeight(event.nativeEvent.layout.height);
  };
  const measureTitle = (event: LayoutChangeEvent) => {
    setTitleHeight(event.nativeEvent.layout.height);
  };

  return (
    <View style={styles.root} testID={testID}>
      {body.kind === "loading" ? (
        <View style={styles.fill}>
          <DetailSkeleton label={body.label} topInset={topInset} hero={body.hero} />
        </View>
      ) : null}
      {body.kind === "error" ? (
        <View style={[styles.fill, belowButtons]}>
          <ErrorState
            cause={body.cause}
            title={body.title}
            message={body.message}
            retryLabel={body.retryLabel}
            onRetry={body.onRetry}
          />
        </View>
      ) : null}
      {body.kind === "unavailable" ? (
        <View style={[styles.fill, belowButtons]}>
          <EmptyState icon="music" message={body.message} />
        </View>
      ) : null}
      {body.kind === "ready" ? (
        <Animated.FlatList
          testID={testID ? `${testID}-list` : undefined}
          data={body.rows ?? []}
          keyExtractor={(row) => row.key}
          renderItem={({ item, index }) => (
            <Animated.View
              testID={`detail-cascade-row-${item.key}`}
              style={entering(
                index < motion.detailCascade.firstRows ? cascade.firstRows : cascade.laterRows,
              )}
            >
              {item.element}
            </Animated.View>
          )}
          onEndReached={body.onEndReached}
          onEndReachedThreshold={END_REACHED_THRESHOLD}
          ListFooterComponent={
            body.loadingMore || (body.afterRows !== undefined && body.afterRows !== null) ? (
              <>
                {body.loadingMore ? (
                  <View
                    style={styles.loadingMore}
                    accessibilityRole="progressbar"
                    accessibilityLabel={body.loadingMore.label}
                    testID={testID ? `${testID}-loading-more` : "detail-loading-more"}
                  >
                    {Array.from({ length: layout.skeletonRows }, (_, row) => (
                      <SkeletonRow key={row} />
                    ))}
                  </View>
                ) : null}
                {body.afterRows !== undefined && body.afterRows !== null ? (
                  <Animated.View
                    testID="detail-cascade-after-rows"
                    style={entering(cascade.laterRows)}
                  >
                    {body.afterRows}
                  </Animated.View>
                ) : null}
              </>
            ) : undefined
          }
          contentContainerStyle={{ paddingBottom: bottomInset }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          ListHeaderComponent={
            <>
              {body.hero === "image" ? (
                <View
                  style={[styles.imageHero, heroMaxHeight]}
                  testID="detail-hero-image"
                  onLayout={measureHero}
                >
                  <Animated.View
                    testID="detail-cascade-hero"
                    style={[styles.imageLayer, entering(cascade.hero)]}
                  >
                    {body.cover.images[0] !== undefined ? (
                      <Picture
                        source={{ uri: imageUri(body.cover.images[0], windowWidth) }}
                        placeholder={{ uri: body.cover.images[0].medium }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        priority="high"
                        accessible={false}
                        testID="detail-hero-photo"
                      />
                    ) : null}
                    <View style={styles.fade} testID="detail-hero-fade">
                      <GradientFill
                        direction="vertical"
                        colors={[color.overlay.clear, color.overlay.clear, color.surface.base]}
                      />
                    </View>
                  </Animated.View>
                  <Animated.View testID="detail-cascade-title" style={entering(cascade.title)}>
                    <Animated.View
                      style={[styles.imageTitle, titleOpacity ? { opacity: titleOpacity } : null]}
                      testID="detail-hero-title"
                    >
                      <Text variant="display" numberOfLines={2}>
                        {body.title}
                      </Text>
                    </Animated.View>
                  </Animated.View>
                </View>
              ) : (
                <>
                  <Animated.View testID="detail-cascade-hero" style={entering(cascade.hero)}>
                    <View
                      style={[
                        styles.hero,
                        { paddingTop: topInset + layout.controlHeight + spacing.sm },
                      ]}
                      testID="detail-hero"
                      onLayout={measureHero}
                    >
                      {body.washColor === null ? (
                        <View style={styles.washNeutral} testID="detail-wash-neutral" />
                      ) : null}
                      <ColorFade
                        color={body.washColor}
                        reduceMotion={reduceMotion}
                        style={styles.heroWash}
                        testID="detail-wash-color"
                      >
                        {(c) => (
                          <GradientFill
                            direction="vertical"
                            color={c}
                            stops={color.gradient.detailHero.stops}
                          />
                        )}
                      </ColorFade>
                      <Animated.View
                        testID="detail-hero-cover"
                        style={
                          coverOpacity
                            ? {
                                opacity: coverOpacity,
                                ...(coverScale ? { transform: [{ scale: coverScale }] } : {}),
                              }
                            : null
                        }
                      >
                        <Cover
                          images={body.cover.images}
                          icon={body.cover.icon}
                          aiCover={body.cover.aiCover}
                          reduceMotion={reduceMotion}
                          shape="square"
                          size={layout.heroCover}
                          elevated
                          priority="high"
                        />
                      </Animated.View>
                    </View>
                  </Animated.View>
                  <Animated.View testID="detail-cascade-title" style={entering(cascade.title)}>
                    <Animated.View
                      style={[styles.title, titleOpacity ? { opacity: titleOpacity } : null]}
                      testID="detail-title"
                      onLayout={measureTitle}
                    >
                      <Text variant="title">{body.title}</Text>
                    </Animated.View>
                  </Animated.View>
                </>
              )}
              <Animated.View testID="detail-cascade-children" style={entering(cascade.children)}>
                {body.children}
                {body.actions !== undefined && body.actions !== null ? (
                  <View style={styles.actions} testID="detail-actions">
                    {body.actions}
                  </View>
                ) : null}
                {(body.rows ?? []).length === 0 && body.empty !== undefined ? body.empty : null}
              </Animated.View>
            </>
          }
        />
      ) : null}
      {body.kind === "ready" && ios && ranges !== null ? (
        <View
          testID="detail-top-bar-blur"
          style={[styles.blur, { height: barHeight }]}
          pointerEvents="none"
        >
          <AlphaMask
            testID="detail-top-bar-blur-mask"
            mask={
              <Animated.View
                testID="detail-top-bar-blur-fade"
                style={[styles.blurFade, { opacity: barOpacity ?? 0 }]}
              >
                <GradientFill
                  direction="vertical"
                  color={color.surface.base}
                  stops={color.gradient.detailStrip.blurMask}
                />
              </Animated.View>
            }
          >
            <BlurFill
              testID="detail-top-bar-blur-view"
              intensity={blur.detailStrip.intensity}
              tint={blur.detailStrip.tint}
            />
          </AlphaMask>
        </View>
      ) : null}
      {body.kind === "ready" ? (
        <Animated.View
          testID="detail-top-bar"
          style={[
            styles.bar,
            {
              height: barHeight,
              paddingTop: barPaddingTop,
              ...(ios ? {} : { backgroundColor: color.surface.base }),
              opacity: barOpacity ?? 0,
            },
          ]}
          pointerEvents={barActive ? "auto" : "none"}
          accessibilityElementsHidden={!barActive}
          importantForAccessibility={barActive ? "auto" : "no-hide-descendants"}
        >
          {ios ? (
            <>
              {body.washColor === null ? (
                <View style={styles.wash} testID="detail-top-bar-wash" pointerEvents="none">
                  <GradientFill
                    direction="vertical"
                    color={color.surface.base}
                    stops={color.gradient.detailStrip.wash}
                  />
                </View>
              ) : null}
              <ColorFade
                color={body.washColor}
                reduceMotion={reduceMotion}
                style={styles.wash}
                testID="detail-top-bar-wash"
              >
                {(c) => (
                  <GradientFill
                    direction="vertical"
                    color={c}
                    stops={color.gradient.detailStrip.wash}
                  />
                )}
              </ColorFade>
              <View style={styles.wash} testID="detail-top-bar-shade" pointerEvents="none">
                <GradientFill
                  direction="vertical"
                  color={color.surface.base}
                  stops={color.gradient.detailStrip.shade}
                />
              </View>
            </>
          ) : (
            <ColorFade
              color={body.washColor}
              reduceMotion={reduceMotion}
              style={styles.wash}
              testID="detail-top-bar-color"
            >
              {(c) => <View style={[styles.wash, { backgroundColor: c }]} />}
            </ColorFade>
          )}
          {/* The buttons are the floating ones; the row keeps a control-height slot under each. Android: Material 3 small top app bar (ADR 027), title from the start after the back, no balancing slot. iOS: title centered between two slots, the more in the trailing one. */}
          <View style={styles.barRow} pointerEvents="box-none" testID="detail-top-bar-row">
            <View style={styles.barSpacer} testID="detail-top-bar-back-slot" />
            <View style={styles.barTitle} testID="detail-top-bar-title">
              <Text variant="subtitle" align={ios ? "center" : "left"} numberOfLines={1}>
                {body.title}
              </Text>
            </View>
            {ios && more ? (
              <IconButton icon="more" accessibilityLabel={more.label} onPress={more.onPress} />
            ) : ios ? (
              <View style={styles.barSpacer} />
            ) : more || toggle ? (
              <View style={styles.barSpacer} testID="detail-top-bar-trailing-slot" />
            ) : null}
          </View>
        </Animated.View>
      ) : null}
      <View
        testID="detail-buttons"
        style={[styles.buttons, buttonsPosition]}
        pointerEvents="box-none"
      >
        <View style={styles.buttonsRow} pointerEvents="box-none">
          {circled(
            "detail-floating-back-circle",
            <IconButton icon="back" accessibilityLabel={backLabel} onPress={onBack} />,
          )}
          {more ? (
            ios ? (
              <Animated.View
                testID="detail-floating-more"
                style={buttonsOpacity ? { opacity: buttonsOpacity } : null}
                pointerEvents={floatingActive ? "box-none" : "none"}
                accessibilityElementsHidden={!floatingActive}
                importantForAccessibility={floatingActive ? "auto" : "no-hide-descendants"}
              >
                <GlassSurface variant="circle">
                  <IconButton icon="more" accessibilityLabel={more.label} onPress={more.onPress} />
                </GlassSurface>
              </Animated.View>
            ) : (
              circled(
                "detail-floating-more-circle",
                <IconButton icon="more" accessibilityLabel={more.label} onPress={more.onPress} />,
              )
            )
          ) : toggle ? (
            <View testID="detail-floating-toggle" pointerEvents="box-none">
              {circled("detail-floating-toggle-circle", toggleButton)}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface.base },
  fill: { flex: 1 },
  hero: { alignItems: "center", paddingBottom: spacing.xl },
  washNeutral: StyleSheet.absoluteFill,
  wash: StyleSheet.absoluteFill,
  heroWash: { ...StyleSheet.absoluteFill, bottom: -layout.heroWashExtension },
  blur: { position: "absolute", top: 0, left: 0, right: 0 },
  blurFade: StyleSheet.absoluteFill,
  imageHero: {
    alignSelf: "stretch",
    aspectRatio: layout.heroImageRatio,
    justifyContent: "flex-end",
  },
  imageLayer: { ...StyleSheet.absoluteFill, backgroundColor: color.surface.card },
  fade: StyleSheet.absoluteFill,
  imageTitle: { paddingHorizontal: layout.gutter, paddingBottom: spacing.lg },
  title: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg },
  actions: { paddingTop: spacing.lg, paddingBottom: spacing.sm },
  loadingMore: { gap: spacing.md, paddingHorizontal: layout.gutter, paddingTop: spacing.md },
  buttons: { position: "absolute", left: layout.gutter, right: layout.gutter },
  bar: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: layout.gutter },
  barRow: {
    height: layout.controlHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  barTitle: { flex: 1 },
  barSpacer: { width: layout.controlHeight },
  circleLayer: StyleSheet.absoluteFill,
  buttonsRow: { flexDirection: "row", justifyContent: "space-between" },
});
