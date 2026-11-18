/**
 * Who a notification is for.
 *
 * A row with no `user_id` is addressed to whoever runs the site — a new
 * signup, a payment, a support ticket. A row with one belongs to that student.
 *
 * The bell component is used in two places, so the audience is a property of
 * the place it is asked from, not of the person asking: an admin reading their
 * own study dashboard is a student at that moment and should not be shown the
 * site's operational traffic there.
 */
export type Audience = "user" | "admin";

/**
 * The row filter for one bell.
 *
 * Takes what the caller asked for and returns the most it is entitled to, so
 * the request can narrow the result but never widen it. A student asking for
 * the operator list gets their own notifications and no error — there is
 * nothing to warn them about, and nothing leaks.
 */
export function notificationFilter(opts: {
  requested: string | null;
  userId: string;
  isAdmin: boolean;
}): string {
  const own = `user_id.eq.${opts.userId}`;
  const wantsOperator = opts.requested === "admin";
  return wantsOperator && opts.isAdmin ? `${own},user_id.is.null` : own;
}
