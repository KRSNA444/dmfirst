'use strict';

function getPromotionStats(db, userId, now = Math.floor(Date.now() / 1000)) {
  const override = db.prepare(`
    SELECT weeklyCommission, totalCommission, directSubordinates, teamSubordinates
    FROM promotion_display_values WHERE user_id = ?
  `).get(userId);
  if (override) return override;

  // Calculate Monday midnight in IST, then convert back to a Unix timestamp.
  const daySeconds = 86400;
  const istOffset = 19800;
  const day = Math.floor((now + istOffset) / daySeconds);
  const weekStart = (day - (day + 3) % 7) * daySeconds - istOffset;
  const commissions = db.prepare(`
    SELECT COALESCE(SUM(commission_amount), 0) AS totalCommission,
      COALESCE(SUM(CASE WHEN created_at BETWEEN ? AND ? THEN commission_amount END), 0) AS weeklyCommission
    FROM commissions WHERE user_id = ?
  `).get(weekStart, now, userId);
  const counts = db.prepare(`
    WITH RECURSIVE team(user_id) AS (
      SELECT user_id FROM users WHERE invited_by = ? AND user_id <> ?
      UNION
      SELECT users.user_id FROM users JOIN team ON users.invited_by = team.user_id
      WHERE users.user_id <> ?
    )
    SELECT COUNT(*) AS teamSubordinates,
      COUNT(CASE WHEN users.invited_by = ? THEN 1 END) AS directSubordinates
    FROM team JOIN users USING (user_id)
  `).get(userId, userId, userId, userId);
  return { ...commissions, ...counts };
}

const agencyOverviewFields = {
  yesterdayCommission: 'amount',
  directRegistrations: 'count',
  directDeposits: 'count',
  directDepositAmount: 'amount',
  directFirstDeposits: 'count',
  teamRegistrations: 'count',
  teamDeposits: 'count',
  teamDepositAmount: 'amount',
  teamFirstDeposits: 'count'
};

function getAgencyOverview(db, userId, now = Math.floor(Date.now() / 1000)) {
  const row = db.prepare('SELECT values_json FROM agency_overview_values WHERE user_id = ?').get(userId);
  if (row) return JSON.parse(row.values_json);
  const day = 86400;
  const istOffset = 19800;
  const today = Math.floor((now + istOffset) / day) * day - istOffset;
  const { amount } = db.prepare(`
    SELECT COALESCE(SUM(commission_amount), 0) AS amount FROM commissions
    WHERE user_id = ? AND created_at >= ? AND created_at < ?
  `).get(userId, today - day, today);
  return {
    ...Object.fromEntries(Object.keys(agencyOverviewFields).map(field => [field, 0])),
    yesterdayCommission: amount
  };
}

module.exports = { getPromotionStats, agencyOverviewFields, getAgencyOverview };
