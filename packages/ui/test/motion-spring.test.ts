// packages/ui/test/motion-spring.test.ts
//
// Tests for the spring tokens.
//
// Tested:
// - motion.springSettle
//
// What is covered:
// - its damping is at least critical for its stiffness, so with no initial velocity it never passes its target
//
// Run with: pnpm --filter @beatly/ui test -- motion-spring
//
// SEE: packages/ui/src/tokens/motion.ts

import { describe, expect, it } from "@jest/globals";

import { motion } from "../src/tokens/motion.ts";

describe("spring tokens", () => {
  it("motion.springSettle never passes its target", () => {
    const { damping, stiffness } = motion.springSettle;
    expect(damping).toBeGreaterThanOrEqual(2 * Math.sqrt(stiffness));
  });
});
