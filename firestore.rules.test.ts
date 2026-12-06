/**
 * Firestore Security Rules Verification Suite (Adversarial Payloads)
 */
export const adversarialCases = [
  {
    name: '01. Unauthenticated Read/Write',
    path: '/families/FAM12345/members',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified Email Write',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. PII Scraping Across Users',
    path: '/users/userB',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. Family Enumeration via list',
    path: '/families',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Cross-Family Member List',
    path: '/families/FAM12345/members',
    auth: { uid: 'outsiderC', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Shadow Field Injection',
    path: '/families/FAM12345/members/userA',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Identity Spoofing on Update',
    path: '/families/FAM12345/members/userB',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. Role Escalation on Join',
    path: '/families/FAM12345/members/userC',
    payload: { role: 'owner' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Resource Poisoning Oversized String',
    path: '/families/FAM12345/members/userA',
    payload: { displayName: 'x'.repeat(200) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Coordinate Poisoning Out of Bounds',
    path: '/families/FAM12345/members/userA',
    payload: { lat: 145.0, lng: -250.0 },
    expected: 'PERMISSION_DENIED',
  },
];
