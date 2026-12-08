import test from "node:test";
import assert from "node:assert/strict";
import { fetchLeetCodeProfile } from "./leetcodeService.js";
import { buildActivitySeries, buildSnapshotPayload } from "./analyticsService.js";

test("calendar permission failures use public fallback or sync without fabricated activity", async (t) => {
  for (const fallbackAllowed of [true, false]) {
    await t.test(`public calendar allowed: ${fallbackAllowed}`, async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (_url, options) => {
        const { query } = JSON.parse(options.body);
        let payload;
        if (query.includes("query publicProfile")) {
          payload = { data: { matchedUser: { profile: {}, submitStatsGlobal: { acSubmissionNum: [{ difficulty: "Easy", count: 12 }] } } } };
        } else if (query.includes("query recentAcSubmissions")) {
          payload = { data: { recentAcSubmissionList: [] } };
        } else if (query.includes("query publicSubmissionCalendar") && fallbackAllowed) {
          payload = { data: { matchedUser: { submissionCalendar: "{}" } } };
        } else {
          payload = { errors: [{ message: "no permission to check the calendar." }] };
        }
        return { ok: true, json: async () => payload };
      };
      try {
        const raw = await fetchLeetCodeProfile("mehakmns");
        const snapshot = buildSnapshotPayload({ rawProfile: raw, mode: "internship" });
        assert.equal(snapshot.metrics.totalSolved, 12);
        assert.equal(snapshot.calendarAvailable, fallbackAllowed);
        assert.equal(snapshot.metrics.streak, null);
        if (!fallbackAllowed) {
          assert.equal(snapshot.metrics.solvedThisWeek, null);
          assert.equal(snapshot.metrics.consistencyScore, null);
          assert.deepEqual(snapshot.activity.last30Days, []);
          assert.match(snapshot.resumeSummary, /cannot be assessed/);
        }
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }
});

test("activity groups timestamps by UTC date regardless of server timezone", () => {
  const now = new Date();
  now.setUTCHours(12, 0, 0, 0);
  const series = buildActivitySeries([{ timestamp: now.getTime() / 1000, count: 3 }], 30);
  assert.equal(series.at(-1).date, now.toISOString().slice(0, 10));
  assert.equal(series.at(-1).count, 3);
});

test("unrelated upstream failures still reject sync", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try {
    await assert.rejects(fetchLeetCodeProfile("mehakmns"), /status 503/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("accessible calendars preserve activity and streak metrics", async () => {
  const originalFetch = globalThis.fetch;
  const timestamp = new Date().setUTCHours(0, 0, 0, 0) / 1000;
  globalThis.fetch = async (_url, options) => {
    const { query } = JSON.parse(options.body);
    assert.equal(query.includes("query publicSubmissionCalendar"), false);
    const data = query.includes("query publicCalendar")
      ? { matchedUser: { userCalendar: { submissionCalendar: JSON.stringify({ [timestamp]: 4 }), streak: 2, totalActiveDays: 10 } } }
      : query.includes("query publicProfile")
        ? { matchedUser: { profile: {} } }
        : { recentAcSubmissionList: [] };
    return { ok: true, json: async () => ({ data }) };
  };
  try {
    const rawProfile = await fetchLeetCodeProfile("mehakmns");
    const snapshot = buildSnapshotPayload({ rawProfile, mode: "internship" });
    assert.equal(snapshot.calendarAvailable, true);
    assert.equal(snapshot.metrics.solvedThisWeek, 4);
    assert.equal(snapshot.metrics.streak, 2);
    assert.equal(snapshot.metrics.totalActiveDays, 10);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
