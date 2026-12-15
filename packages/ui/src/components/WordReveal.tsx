// INFO: the AI's text in the chat, plain text on the background at the full width of its container (typography.body, color.text.primary, no selection and no links), and its entrance: with animate, each word fades in from color.surface.base to color.text.primary, motion.aiChat.words.stagger ms after the previous one (shrunk when the whole entrance would pass motion.aiChat.words.maxTotal: the stagger is then (maxTotal - duration) / (words - 1), so the last word ends at maxTotal), each over motion.aiChat.words.duration on motion.easing.enter (a nested Text span cannot take an opacity, and the text sits on color.surface.base, so the color fade looks the same). The prop is read at mount and a later flip never replays it. Once the entrance started, any re-run of it (a reduce motion flip either way, fast refresh, a remount of the effect such as StrictMode's, which the app does not use) draws the text at rest and never restarts it. It stays ONE Text for assistive technology and the wrapping is that of the plain text (the same characters, only the color of spans changes): words already at rest are one plain string and words not yet started are one span, so at most about motion.aiChat.words.duration / the stagger in use words are spans at once (about 8 with the token stagger, about 91 for 300 words, whose stagger shrinks to maxTotal's), and when the entrance ends the Text holds the plain string. The clock is one Animated.Value on the JS driver (a color cannot run on the native one) that re-renders once per frame while it runs. Under reduce motion the whole text fades in as one block over motion.detailCascade.duration on the native driver, and a flip to reduce motion during the run draws the text at rest.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text as NativeText } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { maxFontScale, typography } from "../tokens/typography.ts";
import { mixWithWhite } from "./mixWithWhite.ts";

interface WordRevealProps {
  text: string;
  // Plays the entrance when the text mounts; read once.
  animate: boolean;
  reduceMotion: boolean;
  testID?: string;
}

const words = motion.aiChat.words;
const ease = Easing.bezier(...motion.easing.enter);

// A word with the spaces after it; the spaces before the first word (index -1) are one unit of their own.
interface Unit {
  index: number;
  text: string;
}

function unitsOf(text: string): readonly Unit[] {
  const units: Unit[] = [];
  let count = 0;
  for (const token of text.split(/(\s+)/)) {
    if (token === "") continue;
    const last = units.at(-1);
    if (/^\s+$/.test(token)) {
      if (last === undefined) units.push({ index: -1, text: token });
      else last.text += token;
    } else {
      units.push({ index: count++, text: token });
    }
  }
  return units;
}

export function WordReveal({ text, animate, reduceMotion, testID }: WordRevealProps) {
  const [play] = useState(() => animate);
  const units = unitsOf(text);
  const count = units.filter((unit) => unit.index >= 0).length;
  const stagger =
    count > 1
      ? Math.min(words.stagger, (words.maxTotal - words.duration) / (count - 1))
      : words.stagger;
  const total = Math.min((count - 1) * stagger + words.duration, words.maxTotal);
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState(() => !play || count === 0);
  const [fade] = useState(() => new Animated.Value(play && reduceMotion ? 0 : 1));
  // Set once the entrance started (the word clock or the fade): any re-run of the effect after that draws the text at rest and never restarts it.
  const started = useRef(false);

  useEffect(() => {
    if (!play || done || count === 0) return;
    if (started.current) {
      fade.setValue(1);
      setDone(true);
      return;
    }
    started.current = true;
    if (reduceMotion) {
      const run = Animated.timing(fade, {
        toValue: 1,
        duration: motion.detailCascade.duration,
        useNativeDriver: true,
      });
      run.start(({ finished }) => {
        if (finished) setDone(true);
      });
      return () => {
        run.stop();
      };
    }
    const clock = new Animated.Value(0);
    const id = clock.addListener(({ value }) => {
      setElapsed(value);
    });
    const run = Animated.timing(clock, {
      toValue: total,
      duration: total,
      easing: (t) => Easing.linear(t),
      useNativeDriver: false,
    });
    run.start(({ finished }) => {
      if (finished) setDone(true);
    });
    return () => {
      run.stop();
      clock.removeListener(id);
    };
  }, [play, reduceMotion, done, count, total, fade]);

  const running = play && !done && !reduceMotion;
  const progressOf = (unit: Unit) => (elapsed - unit.index * stagger) / words.duration;
  const body = () => {
    if (!running) return text;
    const rest = units.filter((unit) => unit.index < 0 || progressOf(unit) >= 1);
    const fading = units.filter((unit) => unit.index >= 0 && progressOf(unit) < 1);
    const active = fading.filter((unit) => progressOf(unit) > 0);
    const pending = fading.filter((unit) => progressOf(unit) <= 0);
    return (
      <>
        {rest.map((unit) => unit.text).join("")}
        {active.map((unit) => (
          <NativeText
            key={unit.index}
            style={{ color: mixWithWhite(color.surface.base, ease(progressOf(unit))) }}
          >
            {unit.text}
          </NativeText>
        ))}
        {pending.length > 0 ? (
          <NativeText style={styles.pending}>
            {pending.map((unit) => unit.text).join("")}
          </NativeText>
        ) : null}
      </>
    );
  };

  return (
    <Animated.View style={[styles.box, { opacity: fade }]} testID={testID}>
      <NativeText style={styles.text} maxFontSizeMultiplier={maxFontScale}>
        {body()}
      </NativeText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch" },
  text: { ...typography.body, color: color.text.primary },
  pending: { color: color.surface.base },
});
