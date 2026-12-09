import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Firestore Security Rules Static Audit', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');

  it('enforces global default deny catch-all at root', () => {
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).toContain('allow read, write: if false;');
  });

  it('enforces email_verified requirement on isAdmin()', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('tikmillions@gmail.com');
  });

  it('prevents non-immutable mutations on ledgerTransactions and payments', () => {
    expect(rulesText).toMatch(/match \/ledgerTransactions\/\{txId\}[\s\S]*allow update, delete: if false;/);
    expect(rulesText).toMatch(/match \/payments\/\{paymentId\}[\s\S]*allow delete: if false;/);
    expect(rulesText).toMatch(/match \/auditLogs\/\{logId\}[\s\S]*allow update, delete: if false;/);
  });

  it('splits private PII into protected subcollections and restricts sellerOrders by sellerOwnerId', () => {
    expect(rulesText).toContain('match /private/{docId}');
    expect(rulesText).toContain('match /addresses/{addressId}');
    expect(rulesText).toContain('existing().sellerOwnerId == request.auth.uid');
  });
});
