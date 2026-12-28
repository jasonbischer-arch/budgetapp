import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';

import { Button, Card, ErrorText, Input, Row, Screen, Segmented, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import {
  Account,
  Bill,
  BillFrequency,
  deleteBill,
  fetchAccounts,
  fetchBills,
  fetchLiabilities,
  Liability,
  saveBill,
  countBillPayments,
} from '@/lib/data';
import { currentBalance, payoff } from '@/lib/debt';
import { money, ordinal, shortDate } from '@/lib/format';
import { today } from '@/lib/schedule';
import { billEmoji } from '@/lib/visuals';

const FREQUENCIES: { value: BillFrequency; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'semimonthly', label: '2× month' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];

type Kind = 'bill' | 'debt';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'bill', label: '🧾 Bill or subscription' },
  { value: 'debt', label: '🏦 Loan or debt' },
];

type DebtKind = NonNullable<Bill['debt_kind']>;
const DEBT_KINDS: { value: DebtKind; label: string }[] = [
  { value: 'auto_loan', label: '🚗 Car loan' },
  { value: 'mortgage', label: '🏠 Mortgage' },
  { value: 'student_loan', label: '🎓 Student loan' },
  { value: 'personal_loan', label: '🏦 Personal loan' },
  { value: 'other', label: '🧾 Other' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseNum = (s: string) => {
  const cleaned = s.replace(/[^0-9.]/g, '');
  return cleaned === '' ? null : Number(cleaned);
};

export default function BillEditor() {
  const c = useTheme();
  const { id, accountId, debt, type, name: prefillName, amount: prefillAmount, day: prefillDay, categoryId, matchKey } =
    useLocalSearchParams<{
      id: string;
      accountId?: string;
      debt?: string;
      type?: 'fixed' | 'variable';
      // Prefilled from a transaction you picked:
      name?: string;
      amount?: string;
      day?: string;
      categoryId?: string;
      matchKey?: string;
    }>();
  const isNew = id === 'new';
  const { household } = useAuth();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [otherBills, setOtherBills] = useState<Bill[]>([]);
  // A new bill that matches one you already have: combine (count it once)?
  const [combine, setCombine] = useState<'ask' | 'yes' | 'no'>('ask');
  const [liabilities, setLiabilities] = useState<Liability[]>([]);
  const [existing, setExisting] = useState<Bill | null>(null);
  const [kind, setKind] = useState<Kind>(debt || accountId ? 'debt' : 'bill');
  const [debtKind, setDebtKind] = useState<DebtKind | null>(null);
  const [expenseType, setExpenseType] = useState<'fixed' | 'variable'>(type === 'variable' ? 'variable' : 'fixed');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<BillFrequency>('monthly');
  const [dueDay, setDueDay] = useState('');
  const [dueDay2, setDueDay2] = useState('');
  const [dueMonth, setDueMonth] = useState<number | null>(null);
  const [balance, setBalance] = useState('');
  const [apr, setApr] = useState('');
  const [linked, setLinked] = useState<string | null>(accountId ?? null);
  const [saving, setSaving] = useState(false);
  const [linkedPayments, setLinkedPayments] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [accts, liabs, bills] = await Promise.all([fetchAccounts(), fetchLiabilities(), fetchBills()]);
      setAccounts(accts.filter((a) => a.type === 'credit' || a.type === 'loan'));
      const cards = new Set(accts.filter((a) => a.type === 'credit').map((a) => a.id));
      setOtherBills(bills.filter((b) => b.id !== id && !(b.account_id && cards.has(b.account_id))));
      setLiabilities(liabs);
      if (!isNew) {
        const b = bills.find((x) => x.id === id);
        if (!b) return setError('Not found');
        setExisting(b);
        countBillPayments(b.id).then(setLinkedPayments).catch(() => {});
        setKind(b.is_debt ? 'debt' : 'bill');
        setDebtKind(b.debt_kind);
        setExpenseType(b.expense_type ?? 'fixed');
        setName(b.name);
        setAmount(b.amount != null ? String(b.amount) : '');
        setFrequency(b.frequency);
        setDueDay(String(b.due_day));
        setDueDay2(b.due_day2 != null ? String(b.due_day2) : '');
        setDueMonth(b.due_month);
        // Show today's paid-down balance, so saving without changes keeps it.
        const now = currentBalance({
          balance: b.balance,
          apr: b.apr,
          payment: b.amount,
          balanceDate: b.balance_date,
          dueDay: b.due_day,
          today: today(),
        });
        setBalance(now != null ? String(now) : '');
        setApr(b.apr != null ? String(b.apr) : '');
        setLinked(b.account_id);
      } else if (prefillName) {
        setName(prefillName);
        if (prefillAmount) setAmount(prefillAmount);
        if (prefillDay) setDueDay(prefillDay);
      } else if (accountId) {
        const a = accts.find((x) => x.id === accountId);
        const l = liabs.find((x) => x.account_id === accountId);
        setName(a ? `${a.name}${a.last_four ? ` ••${a.last_four}` : ''}` : '');
        setDebtKind(a?.subtype === 'auto' ? 'auto_loan' : a?.subtype === 'mortgage' ? 'mortgage' : a?.subtype === 'student' ? 'student_loan' : null);
        if (l?.next_due_date) setDueDay(String(Number(l.next_due_date.slice(8))));
      }
    })().catch((e) => setError(String(e)));
  }, [id, isNew, accountId, prefillName, prefillAmount, prefillDay]);

  const isDebt = kind === 'debt';
  const linkedAccount = accounts.find((a) => a.id === linked);
  const liability = liabilities.find((l) => l.account_id === linked);
  const day = Number(dueDay);
  const day2 = Number(dueDay2);
  const twice = frequency === 'semimonthly';
  const payment = parseNum(amount);
  const bal = parseNum(balance);
  const rate = parseNum(apr);
  const manualDebt = isDebt && !linked;

  // A debt you enter yourself needs balance, rate and payment to pay down.
  const problems: string[] = [];
  if (!name.trim()) problems.push('a name');
  if (payment == null && !(linked && liability?.minimum_payment)) problems.push(isDebt ? 'the monthly payment' : 'the amount');
  if (!(Number.isInteger(day) && day >= 1 && day <= 31)) problems.push('the due day (1–31)');
  if (frequency !== 'monthly' && !twice && !dueMonth) problems.push('the month it’s due');
  if (twice && !(Number.isInteger(day2) && day2 >= 1 && day2 <= 31 && day2 !== day)) problems.push('the second due day (1–31)');
  if (manualDebt && bal == null) problems.push('the balance owed');
  if (manualDebt && rate == null) problems.push('the interest rate (enter 0 if none)');
  if (rate != null && (rate < 0 || rate > 100)) problems.push('an interest rate between 0 and 100');
  const valid = problems.length === 0;

  // Same payment already tracked? (amount within 2%, e.g. a car loan you're
  // entering that was already found in your bank activity)
  const twin =
    isNew && payment != null && payment > 0
      ? otherBills.find((b) => b.amount != null && Math.abs(b.amount - payment) <= Math.max(1, 0.02 * payment))
      : undefined;

  const preview =
    manualDebt && bal != null && rate != null && payment != null ? payoff(bal, rate, payment, today()) : null;

  async function save() {
    if (!household || !valid) return;
    setSaving(true);
    try {
      const balanceChanged = existing
        ? bal !== currentBalance({
            balance: existing.balance,
            apr: existing.apr,
            payment: existing.amount,
            balanceDate: existing.balance_date,
            dueDay: existing.due_day,
            today: today(),
          })
        : true;
      // Combining: the existing bill makes way, and this one takes over its
      // bank payments, so the payment is counted once.
      const merging = twin && combine === 'yes' ? twin : null;
      if (merging) await deleteBill(merging);
      await saveBill(household.id, {
        ...(isNew ? {} : { id }),
        name: name.trim(),
        amount: payment,
        frequency,
        due_day: day,
        due_day2: twice ? day2 : null,
        due_month: frequency === 'monthly' || twice ? null : dueMonth,
        is_debt: isDebt,
        debt_kind: isDebt ? debtKind : null,
        balance: manualDebt ? bal : null,
        // The balance pays down from the day you enter it.
        balance_date: manualDebt ? (balanceChanged || !existing?.balance_date ? today() : existing.balance_date) : null,
        apr: isDebt ? rate : null,
        account_id: isDebt ? linked : null,
        category_id: existing?.category_id ?? categoryId ?? null,
        expense_type: expenseType,
        // Picked from your payments: link that payee's payments to this bill.
        ...(isNew && matchKey ? { match_key: matchKey } : {}),
        ...(merging?.match_key ? { match_key: merging.match_key } : {}),
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  function remove() {
    const go = async () => {
      await deleteBill({ id, detection_key: existing?.detection_key ?? null }).catch((e) => setError(String(e)));
      router.back();
    };
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete ${name}?`)) go();
    } else {
      Alert.alert('Delete', `Delete ${name}?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: go },
      ]);
    }
  }

  const Chip = ({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) => (
    <Pressable
      onPress={onPress}
      accessibilityState={{ selected }}
      style={{
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: Radius.pill,
        borderWidth: 1,
        borderColor: selected ? c.primary : c.border,
        backgroundColor: selected ? c.primary : 'transparent',
      }}>
      <T variant="small" color={selected ? c.primaryText : c.text}>
        {label}
      </T>
    </Pressable>
  );

  return (
    <Screen>
      {existing && linkedPayments != null && (
        <T variant="small">
          {linkedPayments > 0
            ? `🔗 ${linkedPayments} payment${linkedPayments === 1 ? '' : 's'} from your bank belong to this bill. They count here only, not again in a spending category.`
            : '🔗 No bank payments matched yet. Until they do, this bill’s amount is taken out of its category so it isn’t counted twice.'}
        </T>
      )}
      {existing?.detection_key && (
        <Card style={{ padding: Spacing.md, backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
          <T style={{ fontWeight: '600' }}>
            {billEmoji({ name, is_debt: isDebt, debt_kind: debtKind })} Found in your bank activity
          </T>
          <T variant="small">
            {existing.occurrences ? `Paid ${existing.occurrences} times` : 'From your connected account'}
            {existing.last_paid ? `, last on ${shortDate(existing.last_paid)}` : ''}.{' '}
            {existing.auto ? 'Kept up to date automatically; saving changes makes it yours.' : 'Edited by you.'}
          </T>
        </Card>
      )}

      <Card>
        <Segmented options={KINDS} value={kind} onChange={setKind} />
        <T variant="small">Name</T>
        <Input
          value={name}
          onChangeText={setName}
          maxLength={80}
          placeholder={isDebt ? 'e.g. VW Tiguan (Ally)' : 'e.g. Rent, Electric, Netflix'}
        />
        <T variant="small">{twice ? 'Each payment' : isDebt ? 'Monthly payment' : 'Amount'}</T>
        <Input
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder={
            liability?.minimum_payment != null ? `Minimum payment (${money(liability.minimum_payment)})` : '$0.00'
          }
        />
      </Card>

      <Card>
        <T variant="small">Count it as</T>
        <Segmented
          options={[
            { value: 'fixed', label: '📌 Fixed expense' },
            { value: 'variable', label: '🛒 Variable expense' },
          ]}
          value={expenseType}
          onChange={setExpenseType}
        />
        <T variant="small">
          Fixed: a real bill, the same every month (rent, loans, insurance); it shows in Bills &amp; debt and the
          calendar. Variable: changes month to month (e.g. Target runs); it counts as everyday spending instead and
          moves out of your bills.
        </T>
      </Card>

      <Card>
        <T variant="small">How often</T>
        <Segmented
          options={FREQUENCIES}
          value={frequency}
          onChange={(f) => {
            // Splitting a monthly bill into two payments: each is half (and back).
            const n = parseNum(amount);
            if (n != null && f === 'semimonthly' && frequency === 'monthly') setAmount(String(Math.round((n / 2) * 100) / 100));
            if (n != null && f === 'monthly' && frequency === 'semimonthly') setAmount(String(Math.round(n * 2 * 100) / 100));
            if (f === 'semimonthly' && !dueDay2) setDueDay2(String(Math.min(31, (Number(dueDay) || 1) + 15)));
            setFrequency(f);
          }}
        />
        {frequency !== 'monthly' && !twice && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
            {MONTHS.map((m, i) => (
              <Chip key={m} label={m} selected={dueMonth === i + 1} onPress={() => setDueMonth(i + 1)} />
            ))}
          </View>
        )}
        <T variant="small">{twice ? 'First payment, day of the month' : 'Due day of the month'}</T>
        <Input value={dueDay} onChangeText={setDueDay} placeholder="1–31" keyboardType="number-pad" />
        {twice && (
          <>
            <T variant="small">Second payment, day of the month</T>
            <Input value={dueDay2} onChangeText={setDueDay2} placeholder="1–31" keyboardType="number-pad" />
          </>
        )}
        {twice && Number.isInteger(day) && Number.isInteger(day2) && day >= 1 && day2 >= 1 && payment != null ? (
          <T variant="small">
            {money(payment)} on the {ordinal(day)} and {money(payment)} on the {ordinal(day2)}: {money(payment * 2)} a month.
          </T>
        ) : (
          !twice &&
          Number.isInteger(day) &&
          day >= 1 &&
          day <= 31 && (
            <T variant="small">Due on the {ordinal(day)}{day > 28 ? ' (or the last day in shorter months)' : ''}.</T>
          )
        )}
        {twice && <T variant="small">Splitting a monthly bill? Pick 2× month and it halves the amount for you.</T>}
      </Card>

      {isDebt && (
        <Card>
          <T variant="small">What kind of debt?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
            {DEBT_KINDS.map((k) => (
              <Chip key={k.value} label={k.label} selected={debtKind === k.value} onPress={() => setDebtKind(k.value)} />
            ))}
          </View>

          {accounts.length > 0 && (
            <>
              <T variant="small">Connected account (keeps the balance exact)</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
                <Chip label="Not connected" selected={!linked} onPress={() => setLinked(null)} />
                {accounts.map((a) => (
                  <Chip
                    key={a.id}
                    label={`${a.name}${a.last_four ? ` ••${a.last_four}` : ''}`}
                    selected={linked === a.id}
                    onPress={() => setLinked(a.id)}
                  />
                ))}
              </View>
            </>
          )}

          {linkedAccount ? (
            <T variant="small">
              Balance {money(Math.abs(linkedAccount.balance_ledger ?? 0))}, updated from your lender with
              every sync.
            </T>
          ) : (
            <>
              <T variant="small">Balance owed today</T>
              <Input value={balance} onChangeText={setBalance} placeholder="e.g. 14625" keyboardType="decimal-pad" />
            </>
          )}
          <T variant="small">Interest rate (APR %){manualDebt ? ' — required' : ''}</T>
          <Input
            value={apr}
            onChangeText={setApr}
            keyboardType="decimal-pad"
            placeholder={liability?.apr != null ? `${liability.apr} (from your lender)` : 'e.g. 6.9'}
          />

          {preview && (
            <View style={{ backgroundColor: c.primarySoft, borderRadius: Radius.md, padding: Spacing.md, gap: 4 }}>
              {preview.months == null ? (
                <T color={c.negative} style={{ fontWeight: '600' }}>
                  The payment doesn&apos;t cover the monthly interest ({money(preview.nextInterest)}), so this
                  debt would never be paid off.
                </T>
              ) : (
                <>
                  <T style={{ fontWeight: '700' }}>
                    Paid off in {preview.months} months (
                    {new Date(preview.payoffDate + '-01T12:00:00').toLocaleDateString('en-US', {
                      month: 'short',
                      year: 'numeric',
                    })}
                    )
                  </T>
                  <T variant="small">
                    Next payment: {money(preview.nextInterest)} interest + {money(preview.nextPrincipal)} toward the
                    balance. About {money(preview.interest)} in interest left in total.
                  </T>
                  <T variant="small">The balance goes down automatically each month, and so does your net worth debt.</T>
                </>
              )}
            </View>
          )}
        </Card>
      )}

      {!valid && problems.length > 0 && (name || amount || dueDay) && (
        <T variant="small" color={c.warning}>
          Still needed: {problems.join(', ')}.
        </T>
      )}
      {twin && combine !== 'no' && (
        <Card style={{ borderColor: c.warning }}>
          <T style={{ fontWeight: '700' }}>Is this the same as “{twin.name}”?</T>
          <T variant="small">
            You already have {twin.name} for {money(twin.amount ?? 0)}, due the {ordinal(twin.due_day)}. If it&apos;s the
            same payment, combine them so it&apos;s counted once: this one replaces it and takes over its bank payments.
          </T>
          <Row style={{ gap: Spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Button
                title={combine === 'yes' ? '✓ Will combine' : 'Same payment: combine'}
                onPress={() => setCombine('yes')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Different payment" kind="secondary" onPress={() => setCombine('no')} />
            </View>
          </Row>
        </Card>
      )}
      <ErrorText message={error} />
      <Button title="Save" onPress={save} loading={saving} disabled={!valid} />
      {!isNew && <Button title="Delete" kind="danger" onPress={remove} />}
      <View style={{ height: Spacing.xl }} />
    </Screen>
  );
}
