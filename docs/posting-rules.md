# Financial Posting Rules (v1 — updated per client)

Corrections applied:
- NO PAYE and NO NSSF. Payroll is simple: Dr Salaries & Wages / Cr Bank (or Cr Cash – Office).
- Till sheet = PHYSICAL CASH ONLY (account 1000). Loans, bank, MTN, Airtel and account transfers between non-cash accounts never appear on a till sheet.
- Cash received outside the cashier's drawer (e.g., a cash loan taken by the director) posts to 1005 Cash – Office (non-till), never to 1000 Cash at Hand.

All amounts are integer UGX. Every posted journal entry is balanced and inserted in one DB transaction.

## Chart of accounts
ASSETS
1000 Cash at Hand (cashier till)        1005 Cash – Office (non-till)
1010 MTN Mobile Money                   1020 Airtel Money
1030 Bank – Main                        1100 Accounts Receivable
1200 Inventory                          1300 Prepaid Expenses
1500 Fixed Assets
LIABILITIES
2000 Accounts Payable                   2100 Customer Deposits
2200 Loans Payable                      2300 Accrued Salaries (reserved)
EQUITY
3000 Owner's Capital                    3100 Retained Earnings
REVENUE
4000 Room Revenue  4010 Restaurant Revenue  4020 Bar Revenue  4030 Event/Venue Revenue  4040 Other Income
EXPENSES
5000 COGS  5100 Salaries & Wages  5110 Rent  5120 Utilities  5130 Repairs & Maintenance
5140 Transport  5150 Supplies  5160 Interest Expense  5170 Wastage/Breakages
5180 Cash Shortage  5190 Bank Charges

## Order lifecycle (restaurant/bar)
- Order marked SERVED:
  Dr 1100 AR (total) / Cr 4010 (or 4020) Revenue (total)
  Dr 5000 COGS (recipe cost) / Cr 1200 Inventory (recipe cost)
- Payment at/after served (cash): Dr 1000 / Cr 1100
- Split payment (e.g. 30k cash + 20k MTN): Dr 1000 30k / Dr 1010 20k / Cr 1100 50k
- Partial payment on credit: Dr 1000 30k / Cr 1100 30k (remaining 20k stays in AR)
- Payment BEFORE served: Dr 1000 / Cr 2100 Customer Deposits; at served: Dr 2100 / Cr Revenue

## Accommodation
- Deposit: Dr 1000 / Cr 2100 Customer Deposits
- Check-out (stay 300k, deposit 100k, balance 200k):
  Dr 2100 100k / Dr 1100 200k / Cr 4000 300k
- Balance paid: Dr 1000 / Cr 1100

## Transfers (never revenue or expense)
- Cash till → Bank 300k: Dr 1030 300k / Cr 1000 300k   (appears on till sheet as cash out)
- Till → Office cash 100k: Dr 1005 100k / Cr 1000 100k (appears on till sheet as cash out)
- MTN → Bank 300k: Dr 1030 / Cr 1010 (NOT on till sheet)

## Expenses
- Utilities paid from till cash 100k: Dr 5120 / Cr 1000
- Paid from bank: Dr 5120 / Cr 1030 (NOT on till sheet)

## Loans (never on a till sheet)
- Loan into bank 1,000,000: Dr 1030 / Cr 2200
- Loan received as physical cash by director: Dr 1005 Cash – Office / Cr 2200 (not 1000)
- Repayment: principal 200k + interest 50k from bank:
  Dr 2200 200k / Dr 5160 50k / Cr 1030 250k

## Inventory
- Received on credit 200k: Dr 1200 / Cr 2000; stock movement +qty at location
- Received cash from till 200k: Dr 1200 / Cr 1000; movement +qty
- Pay supplier from bank 200k: Dr 2000 / Cr 1030
- Location transfer (Bar→Kitchen): no GL entry; linked -qty/+qty movements
- Approved wastage 5k: Dr 5170 / Cr 1200; -qty with reason + approver

## Payroll (v1 — no PAYE/NSSF)
- Pay salaries 500k from bank: Dr 5100 / Cr 1030
- Paid in office cash: Dr 5100 / Cr 1005

## Till sheet (physical cash only)
A till sheet is an operational view of account 1000 movements for one cashier/shift:
opening float, cash sales/receipts, cash expenses, cash refunds, cash transfer to/from bank or office,
cash handovers, expected closing, counted cash, shortage/surplus.
It NEVER includes: bank, MTN, Airtel, loans, credit sales, accrued items, non-cash expenses, transfers between non-cash accounts.
Opening float creates no GL entry (physical cash already on premises).
Close shortage 5k: Dr 5180 / Cr 1000. Close surplus 2k: Dr 1000 / Cr 4040.
Next shift inherits reconciled closing balance; unexplained differences are never silently carried forward.

## Reversals
Never delete posted entries. Create a reversal entry with reversal_of = original_id and swapped Dr/Cr.
Requires an approved approval_requests row (reason, requester, approver, timestamps). Original stays visible permanently.