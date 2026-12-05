/**
 * Firestore Security Rules — Dirty Dozen Test Matrix Specification
 *
 * Verifies the 12 adversarial payloads defined in security_spec.md against
 * firestore.rules when run with the Firebase Rules Unit Testing emulator.
 * Kept type-safe with zero runtime side effects in production builds.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Title Create',
    operation: 'create',
    path: '/titles/iron-man',
    auth: { uid: 'admin-1', email: 'isaaq.2889@gmail.com', email_verified: true },
    payload: { slug: 'iron-man', title: 'Iron Man', shadowFlag: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Spoofing of Bootstrap Admin',
    operation: 'create',
    path: '/titles/iron-man',
    auth: { uid: 'spoof-1', email: 'isaaq.2889@gmail.com', email_verified: false },
    payload: { slug: 'iron-man', title: 'Iron Man' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-Assigned Admin Escalation',
    operation: 'create',
    path: '/admins/attacker-1',
    auth: { uid: 'attacker-1', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'attacker-1', email: 'attacker@example.com', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User Profile PII Read',
    operation: 'get',
    path: '/users/victim-1',
    auth: { uid: 'attacker-1', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing in Progress Document',
    operation: 'create',
    path: '/users/user-1/progress/iron-man',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { userId: 'victim-1', titleId: 'iron-man', status: 'watched' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned Progress Referencing Missing Title',
    operation: 'create',
    path: '/users/user-1/progress/does-not-exist',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { userId: 'user-1', titleId: 'does-not-exist', status: 'watched' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path ID Poisoning with Oversized/Invalid Characters',
    operation: 'create',
    path: '/titles/' + 'a'.repeat(150),
    auth: { uid: 'admin-1', email: 'isaaq.2889@gmail.com', email_verified: true },
    payload: { slug: 'iron-man' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client Timestamp Forgery on Audit Log',
    operation: 'create',
    path: '/audit_logs/log-forged',
    auth: { uid: 'admin-1', email: 'isaaq.2889@gmail.com', email_verified: true },
    payload: {
      actorUid: 'admin-1',
      actorEmail: 'isaaq.2889@gmail.com',
      action: 'create_title',
      targetId: 'iron-man',
      summary: 'Forged time',
      diffSummary: '',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Audit Log Immutability Breach Attempt',
    operation: 'delete',
    path: '/audit_logs/log-1',
    auth: { uid: 'admin-1', email: 'isaaq.2889@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Reopening Terminal Completed Replan Job',
    operation: 'update',
    path: '/replan_jobs/job-completed',
    auth: { uid: 'admin-1', email: 'isaaq.2889@gmail.com', email_verified: true },
    payload: { status: 'running' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning with Oversized Tagline',
    operation: 'update',
    path: '/titles/iron-man',
    auth: { uid: 'admin-1', email: 'isaaq.2889@gmail.com', email_verified: true },
    payload: { tagline: 'x'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unfiltered Public List Scraping Draft Titles',
    operation: 'list',
    path: '/titles',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
];
