import { and, eq, sql } from 'drizzle-orm';
import { accounts, journalEntries, journalLines } from '@hms/db';

export class AccountingError extends Error {}

export type JournalLineInput = {
  accountCode?: string;
  accountId?: string;
  debit?: number;
  credit?: number;
  memo?: string | null;
};

export type PostJournalInput = {
  hotelId: string;
  entryDate?: Date;
  description: string;
  referenceType?: string | null;
  referenceId?: string | null;
  postedByUserId?: string | null;
  lines: JournalLineInput[];
};

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

async function nextEntryNumber(tx: any, hotelId: string): Promise<string> {
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(journalEntries)
    .where(eq(journalEntries.hotelId, hotelId));
  let n = (rows[0]?.count ?? 0) + 1;
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = `JE-${String(n).padStart(4, '0')}`;
    const existing = await tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(and(eq(journalEntries.hotelId, hotelId), eq(journalEntries.entryNumber, candidate)))
      .limit(1);
    if (!existing[0]) return candidate;
    n++;
  }
  return `JE-${Date.now()}`;
}

export async function postJournalEntry(tx: any, input: PostJournalInput) {
  if (!input.lines || input.lines.length < 2) {
    throw new AccountingError('Journal entry requires at least two lines');
  }

  const accountRows = await tx.select().from(accounts).where(eq(accounts.hotelId, input.hotelId));
  const byCode = new Map<string, any>((accountRows as any[]).map((a: any): [string, any] => [a.code, a]));
  const byId = new Map<string, any>((accountRows as any[]).map((a: any): [string, any] => [a.id, a]));

  let totalDebit = 0;
  let totalCredit = 0;
  const resolved = input.lines.map((l, idx) => {
    const acc = l.accountId ? byId.get(l.accountId) : l.accountCode ? byCode.get(l.accountCode) : null;
    if (!acc) throw new AccountingError(`Account not found for line ${idx + 1}`);
    if (!acc.isActive) throw new AccountingError(`Account ${acc.code} is inactive`);

    const debit = round2(l.debit ?? 0);
    const credit = round2(l.credit ?? 0);
    if (debit < 0 || credit < 0) throw new AccountingError('Debit/credit must be non-negative');
    if (debit > 0 && credit > 0) throw new AccountingError('Line cannot have both debit and credit');
    if (debit === 0 && credit === 0) throw new AccountingError('Line must have a debit or credit');

    totalDebit += debit;
    totalCredit += credit;
    return { accountId: acc.id, debit, credit, memo: l.memo ?? null };
  });

  totalDebit = round2(totalDebit);
  totalCredit = round2(totalCredit);
  if (Math.abs(totalDebit - totalCredit) > 0.009) {
    throw new AccountingError(`Journal not balanced (Dr ${totalDebit} vs Cr ${totalCredit})`);
  }
  if (totalDebit <= 0) throw new AccountingError('Journal total must be positive');

  const entryNumber = await nextEntryNumber(tx, input.hotelId);
  const inserted = await tx
    .insert(journalEntries)
    .values({
      hotelId: input.hotelId,
      entryNumber,
      entryDate: input.entryDate ?? new Date(),
      description: input.description,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      status: 'posted',
      postedByUserId: input.postedByUserId ?? null
    })
    .returning();
  const entry = inserted[0]!;

  await tx.insert(journalLines).values(
    resolved.map((l) => ({
      journalEntryId: entry.id,
      accountId: l.accountId,
      debit: l.debit.toFixed(2),
      credit: l.credit.toFixed(2),
      memo: l.memo
    }))
  );

  return entry;
}

export async function reverseJournalEntry(
  tx: any,
  input: { hotelId: string; entryId: string; reason: string; postedByUserId?: string | null }
) {
  const rows = await tx
    .select()
    .from(journalEntries)
    .where(and(eq(journalEntries.id, input.entryId), eq(journalEntries.hotelId, input.hotelId)))
    .limit(1);
  const orig = rows[0];
  if (!orig) throw new AccountingError('Journal entry not found');
  if (orig.status === 'reversed') throw new AccountingError('Journal entry already reversed');
  if (orig.referenceType === 'reversal') throw new AccountingError('Cannot reverse a reversal entry');

  const lines = await tx.select().from(journalLines).where(eq(journalLines.journalEntryId, orig.id));
  if ((lines as any[]).length === 0) throw new AccountingError('Original entry has no lines');

  const reversalLines = (lines as any[]).map((l: any) => ({
    accountId: l.accountId,
    debit: Number(l.credit),
    credit: Number(l.debit),
    memo: `Reversal: ${input.reason}`
  }));

  const entryNumber = await nextEntryNumber(tx, input.hotelId);
  const inserted = await tx
    .insert(journalEntries)
    .values({
      hotelId: input.hotelId,
      entryNumber,
      entryDate: new Date(),
      description: `Reversal of ${orig.entryNumber}: ${input.reason}`,
      referenceType: 'reversal',
      referenceId: orig.id,
      status: 'posted',
      reversalOf: orig.id,
      postedByUserId: input.postedByUserId ?? null
    })
    .returning();
  const rev = inserted[0]!;

  await tx.insert(journalLines).values(
    reversalLines.map((l: any) => ({
      journalEntryId: rev.id,
      accountId: l.accountId,
      debit: l.debit.toFixed(2),
      credit: l.credit.toFixed(2),
      memo: l.memo
    }))
  );

  await tx.update(journalEntries).set({ status: 'reversed' }).where(eq(journalEntries.id, orig.id));
  return rev;
}