const MATRIX = {
  HIGH: { HIGH: 'CRITICAL', MEDIUM: 'HIGH', LOW: 'MEDIUM' },
  MEDIUM: { HIGH: 'HIGH', MEDIUM: 'MEDIUM', LOW: 'LOW' },
  LOW: { HIGH: 'MEDIUM', MEDIUM: 'LOW', LOW: 'LOW' },
};
const PRIORITY_ASSESSMENT = {
  LOW: { impact: 'LOW', urgency: 'LOW' },
  MEDIUM: { impact: 'MEDIUM', urgency: 'MEDIUM' },
  HIGH: { impact: 'HIGH', urgency: 'MEDIUM' },
  CRITICAL: { impact: 'HIGH', urgency: 'HIGH' },
};

export function calculatePriority(impact, urgency) {
  if (!MATRIX[impact]?.[urgency]) return 'MEDIUM';
  return MATRIX[impact][urgency];
}

export function assessmentForPriority(priority) {
  return PRIORITY_ASSESSMENT[priority] || PRIORITY_ASSESSMENT.MEDIUM;
}

export { MATRIX as IMPACT_URGENCY_PRIORITY_MATRIX };
