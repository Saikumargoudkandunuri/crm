import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateProjectPaymentSummary,
  canAssignRole,
  canDeactivateUser,
  canEnterProjectStage,
  evaluatePasswordStrength,
  findSiteVisitConflict,
  isReassignmentChurnFlagged,
  isTenXAmountAnomaly,
  leadNeedsNextStep,
  suggestNoAnswerRetry,
  validateCallOutcome,
  validateLostReason,
} from './rules';
import { formatINRFromPaise, normalizeIndianPhone } from './format';
import { Project, Role, SiteVisit, User } from '../types/domain';

test('INR formatting uses Indian digit grouping', () => {
  assert.equal(formatINRFromPaise(124500000), 'Rs 12,45,000');
  assert.equal(formatINRFromPaise(5000000), 'Rs 50,000');
  assert.equal(formatINRFromPaise(-1000000), '-Rs 10,000');
});

test('Phone normalization handles +91, spaces, and leading 0', () => {
  assert.equal(normalizeIndianPhone('+91 9848012345'), '+91 98480 12345');
  assert.equal(normalizeIndianPhone('098480-12345'), '+91 98480 12345');
  assert.equal(normalizeIndianPhone('9848012345'), '+91 98480 12345');
});

test('Rule 1: Open lead without open follow-up needs next step', () => {
  const lead = { id: 'l1', stage: 'Contacted' } as any;
  assert.equal(leadNeedsNextStep(lead, []), true);
  assert.equal(
    leadNeedsNextStep(lead, [{ id: 'f1', leadId: 'l1', status: 'completed' } as any]),
    true
  );
  assert.equal(
    leadNeedsNextStep(lead, [{ id: 'f2', leadId: 'l1', status: 'open' } as any]),
    false
  );
  assert.equal(leadNeedsNextStep({ id: 'l2', stage: 'Lost' } as any, []), false);
});

test('Rule 1: Lost reason requires note >= 10 chars when Other', () => {
  assert.equal(validateLostReason(undefined, '').valid, false);
  assert.equal(validateLostReason('Price', '').valid, true);
  assert.equal(validateLostReason('Other', 'short').valid, false);
  assert.equal(validateLostReason('Other', 'Customer relocating abroad next year').valid, true);
});

test('Rule 2: Call outcome validation enforces mandatory note and fields', () => {
  assert.equal(
    validateCallOutcome({ outcome: 'Spoke', note: 'Too short', nextFollowUpAt: new Date().toISOString() }).valid,
    false
  );
  assert.equal(
    validateCallOutcome({
      outcome: 'Spoke',
      note: 'Customer wants matte brass kitchen finish quote.',
      nextFollowUpAt: new Date().toISOString(),
    }).valid,
    true
  );
  assert.equal(
    validateCallOutcome({
      outcome: 'Tapped by mistake',
      note: '',
    }).valid,
    true
  );
});

test('Rule 2: No answer retry scheduler respects IST working hours', () => {
  const settings = {
    noAnswerRetryHoursFirst: 2,
    noAnswerRetryHourMorning: 10,
    noAnswerRetryMinMorning: 30,
    noAnswerWorkdayStartHour: 10,
    noAnswerWorkdayEndHour: 19,
    noAnswerMaxBeforeManagerFlag: 3,
  };
  // 2026-12-22 10:00 IST = 04:30 UTC
  const morning = new Date('2026-12-22T04:30:00.000Z');
  const first = suggestNoAnswerRetry(0, settings, morning);
  assert.equal(first.flagManager, false);
  assert.equal(new Date(first.suggestedIso).getTime() - morning.getTime(), 2 * 3600 * 1000);

  // 2026-12-22 18:00 IST = 12:30 UTC -> +2h would be 20:00, outside 10-19
  const evening = new Date('2026-12-22T12:30:00.000Z');
  const fallback = suggestNoAnswerRetry(0, settings, evening);
  assert.match(fallback.label, /Tomorrow 10:30/);

  const third = suggestNoAnswerRetry(2, settings, morning);
  assert.equal(third.flagManager, true);
});

test('Rule 3: Site visit 2-hour conflict detection & churn flag', () => {
  const visits: SiteVisit[] = [
    {
      id: 'v1',
      leadId: 'l1',
      assigneeId: 'u1',
      assignedById: 'u2',
      scheduledAt: '2026-12-23T05:30:00.000Z',
      status: 'scheduled',
      version: 1,
      createdAt: '',
      updatedAt: '',
    },
  ];
  assert.ok(findSiteVisitConflict('u1', '2026-12-23T06:30:00.000Z', visits));
  assert.equal(findSiteVisitConflict('u1', '2026-12-23T08:00:00.000Z', visits), undefined);
  assert.equal(findSiteVisitConflict('u2', '2026-12-23T06:30:00.000Z', visits), undefined);

  const now = new Date('2026-12-23T10:00:00.000Z');
  const log = [
    { leadId: 'l1', at: '2026-12-23T06:00:00.000Z' },
    { leadId: 'l1', at: '2026-12-23T07:00:00.000Z' },
    { leadId: 'l1', at: '2026-12-23T08:00:00.000Z' },
    { leadId: 'l1', at: '2026-12-23T09:00:00.000Z' },
  ];
  assert.equal(isReassignmentChurnFlagged('l1', log, now), true);
});

test('Rule 5: 10x amount anomaly detection', () => {
  assert.equal(isTenXAmountAnomaly(10000000, 100000000), true);
  assert.equal(isTenXAmountAnomaly(10000000, 900000), true);
  assert.equal(isTenXAmountAnomaly(10000000, 12500000), false);
});

test('Rule 7: 20% advance payment gate math in integer paise', () => {
  const stages = [
    'Won',
    'Booking and advance',
    'Design assigned',
    'Design in progress',
    'Production',
  ];
  const project: Project = {
    id: 'p1',
    code: 'PRJ-1',
    leadId: 'l1',
    customerId: 'c1',
    customerName: 'Test',
    title: 'Test',
    locality: 'Gachibowli',
    acceptedQuotationId: 'q1',
    acceptedQuotationLabel: 'Q-01 v1',
    contractValuePaise: 100000000, // Rs 10,00,000
    stage: 'Design assigned',
    salesOwnerId: 'u1',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
  const at19 = [{ id: 'pay1', projectId: 'p1', amountPaise: 19000000 } as any];
  assert.equal(calculateProjectPaymentSummary(project, at19, 20).percentReceived, 19);
  assert.equal(canEnterProjectStage(project, 'Design in progress', at19, 20, stages).allowed, false);

  const at20 = [{ id: 'pay1', projectId: 'p1', amountPaise: 20000000 } as any];
  assert.equal(calculateProjectPaymentSummary(project, at20, 20).percentReceived, 20);
  assert.equal(canEnterProjectStage(project, 'Design in progress', at20, 20, stages).allowed, true);

  const overridden = { ...project, gateOverride: { id: 'o1' } as any };
  assert.equal(canEnterProjectStage(overridden, 'Design in progress', at19, 20, stages).allowed, true);
});

test('Rule 8: Role hierarchy and last Admin protection', () => {
  assert.equal(canAssignRole(Role.Manager, Role.Administrator).allowed, false);
  assert.equal(canAssignRole(Role.Manager, Role.CEO).allowed, false);
  assert.equal(canAssignRole(Role.HR, Role.CEO).allowed, false);
  assert.equal(canAssignRole(Role.Manager, Role.Salesperson).allowed, true);
  assert.equal(canAssignRole(Role.Administrator, Role.CEO).allowed, true);

  const onlyAdmin: User = {
    id: 'u-admin',
    fullName: 'Admin',
    phone: '+91 90000 00001',
    role: Role.Administrator,
    team: 'Ops',
    status: 'active',
    avatarColor: '#312e81',
    notificationPermission: 'granted',
    createdAt: '',
  };
  const ceo: User = { ...onlyAdmin, id: 'u-ceo', role: Role.CEO };
  assert.equal(canDeactivateUser(ceo, onlyAdmin, [onlyAdmin, ceo]).allowed, false);
  assert.equal(evaluatePasswordStrength('password123').valid, false);
  assert.equal(evaluatePasswordStrength('short').valid, false);
  assert.equal(evaluatePasswordStrength('HydInteriors#2026').valid, true);
});
