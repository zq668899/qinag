import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  alignSeries,
  formatPct,
  shiftMonths,
  sliceWindow,
  summarizeWindow,
  totalReturnPath,
} from "./returns.js";

const root = dirname(fileURLToPath(import.meta.url));
const prices = JSON.parse(readFileSync(join(root, "data", "prices.json"), "utf8"));

describe("shiftMonths", () => {
  it("rolls back three years from the current as-of date", () => {
    assert.equal(shiftMonths("2026-08-18", 36), "2023-08-18");
  });
});

describe("totalReturnPath", () => {
  it("normalizes the first print to zero", () => {
    assert.deepEqual(
      totalReturnPath([100, 110, 90]).map((v) => Number(v.toFixed(8))),
      [0, 10, -10],
    );
  });
});

describe("screenshot vs current trend", () => {
  const aligned = alignSeries(prices.series);

  it("keeps the screenshot QQQ print of 687.99 on 2026-07-31", () => {
    const i = aligned.dates.indexOf("2026-07-31");
    assert.ok(i >= 0);
    assert.equal(aligned.qqqPx[i], 687.99);
  });

  it("reproduces CGDV edging QQQ at the screenshot 3Y endpoint", () => {
    const snap = summarizeWindow(
      sliceWindow(aligned, "SNAP", prices.asOf, prices.snapshot),
    );
    assert.equal(snap.startDate, "2023-08-01");
    assert.equal(snap.endDate, "2026-07-31");
    assert.equal(snap.qPrice, 687.99);
    // Yahoo is missing CGDV on 2026-07-31; forward-fill from 2026-07-30.
    assert.ok(Math.abs(snap.qEnd - 82.87) < 0.05);
    assert.ok(snap.cEnd > snap.qEnd);
    assert.ok(snap.spreadEnd < 0);
  });

  it("shows QQQ reclaiming the 3Y lead by 2026-08-18", () => {
    const now = summarizeWindow(sliceWindow(aligned, "3Y", prices.asOf, prices.snapshot));
    assert.equal(now.startDate, "2023-08-18");
    assert.equal(now.endDate, "2026-08-18");
    assert.ok(Math.abs(now.qEnd - 103.85) < 0.1);
    assert.ok(Math.abs(now.cEnd - 96.6) < 0.1);
    assert.ok(now.spreadEnd > 7);
    assert.ok(now.qVol > now.cVol);
    assert.ok(now.beta < 0.7);
  });

  it("confirms the rebound after the screenshot date is QQQ-led", () => {
    const fromShot = aligned.dates.indexOf("2026-07-31");
    const toNow = aligned.dates.indexOf("2026-08-18");
    const qMove = (aligned.qqqAdj[toNow] / aligned.qqqAdj[fromShot] - 1) * 100;
    const cMove = (aligned.cgdvAdj[toNow] / aligned.cgdvAdj[fromShot] - 1) * 100;
    assert.ok(qMove > 4);
    assert.ok(cMove > 1);
    assert.ok(qMove - cMove > 1.5);
  });
});

describe("formatPct", () => {
  it("keeps the screenshot sign convention", () => {
    assert.equal(formatPct(82.54), "+82.54%");
    assert.equal(formatPct(-1.2), "-1.20%");
  });
});
