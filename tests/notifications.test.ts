import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationFilter } from "../lib/notifications";

/**
 * Which rows the bell is allowed to show.
 *
 * A notification addressed to nobody (`user_id is null`) is an operator's
 * business: a new signup, a payment, a support ticket. One addressed to a
 * student is theirs. The same bell component sits in the student dashboard and
 * in the admin panel, so the audience has to come from where the bell is —
 * deciding it from the role alone put the site's payment and signup
 * notifications in front of an admin who was using the study dashboard as a
 * student.
 *
 * The request may ask, but it may not escalate: the answer is always the
 * intersection of what was asked for and what the session allows.
 */

const USER = "11111111-1111-4111-8111-111111111111";

test("the dashboard bell shows only the student's own notifications", () => {
  const filter = notificationFilter({ requested: "user", userId: USER, isAdmin: false });

  assert.equal(filter, `user_id.eq.${USER}`);
});

test("an admin using the student dashboard does not see operator notifications", () => {
  const filter = notificationFilter({ requested: "user", userId: USER, isAdmin: true });

  assert.equal(filter, `user_id.eq.${USER}`);
  assert.ok(!filter.includes("is.null"), "operator rows leaked into the dashboard bell");
});

test("the admin bell also shows the notifications addressed to nobody", () => {
  const filter = notificationFilter({ requested: "admin", userId: USER, isAdmin: true });

  assert.equal(filter, `user_id.eq.${USER},user_id.is.null`);
});

test("a student asking for the admin list gets only their own", () => {
  const filter = notificationFilter({ requested: "admin", userId: USER, isAdmin: false });

  assert.equal(filter, `user_id.eq.${USER}`);
  assert.ok(!filter.includes("is.null"), "a student could read operator notifications");
});

test("no stated audience is treated as the student's own", () => {
  const filter = notificationFilter({ requested: null, userId: USER, isAdmin: true });

  assert.equal(filter, `user_id.eq.${USER}`);
});
