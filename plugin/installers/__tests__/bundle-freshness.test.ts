import { describe, expect, it } from "vitest";
import { checkBundleFreshness } from "../../../scripts/check-bundle.mjs";

describe("plugin/bundle freshness", () => {
  it("matches the current plugin source hash", () => {
    const res = checkBundleFreshness();
    expect(res).toEqual(expect.objectContaining({ fresh: true }));
  });
});
