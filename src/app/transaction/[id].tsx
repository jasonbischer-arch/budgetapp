import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { Button, Card, Chip, ErrorText, Input, Row, Screen, Segmented, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import {
  applyCategoryRule,
  Category,
  CategoryRule,
  deleteCategoryRule,
  excludePayee,
  fetchCategoryRules,
  fetchCategories,
  fetchExcludedPayees,
  fetchGoals,
  Goal,
  includePayee,
  Transaction,
  updateTransaction,
} from '@/lib/data';
import { money, shortDate } from '@/lib/format';
import { payeeKey } from '@/lib/insights';
import { supabase } from '@/lib/supabase';
import { categoryEmoji } from '@/lib/visuals';

// Spending first, then income, then savings/transfers.
const KIND_ORDER = { expense: 0, income: 1, savings: 2, transfer: 3 } as const;

export default function TransactionDetail() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [txn, setTxn] = useState<Transaction | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [excluded, setExcluded] = useState(false);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  // "Always put this place in this category" (a rule for past and future).
  const [rule, setRule] = useState<CategoryRule | null>(null);
  const [makeRule, setMakeRule] = useState(false);
  const [originalCat, setOriginalCat] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Is every transaction from this place left out of the budget?
  const { household } = useAuth();
  const [placeExcluded, setPlaceExcluded] = useState(false);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeNote, setPlaceNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [{ data, error }, cats, places, gs, rules] = await Promise.all([
        supabase.from('transactions').select('*').eq('id', id).single(),
        fetchCategories(),
        fetchExcludedPayees().catch(() => []),
        fetchGoals().catch(() => []),
        fetchCategoryRules().catch(() => []),
      ]);
      if (error) return setError(error.message);
      const t = data as Transaction;
      setTxn(t);
      setCategories(cats);
      setCategoryId(t.category_id);
      setNotes(t.notes ?? '');
      setExcluded(t.excluded);
      setGoalId(t.goal_id ?? null);
      setGoals(gs);
      setOriginalCat(t.category_id);
      const k = payeeKey(t.merchant, t.description);
      setRule(rules.find((r) => r.payee_key === k) ?? null);
      const key = payeeKey(t.merchant, t.description);
      setPlaceExcluded(!!key && places.some((p) => p.payee_key === key));
    })().catch((e) => setError(String(e)));
  }, [id]);

  // Back from creating a category: show it, and the transaction's new category.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      (async () => {
        const [cats, { data }] = await Promise.all([
          fetchCategories(),
          supabase.from('transactions').select('category_id').eq('id', id).single(),
        ]);
        setCategories(cats);
        if (data) setCategoryId((data as { category_id: string | null }).category_id);
      })().catch(() => {});
    }, [id]),
  );

  const sorted = [...categories].sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name),
  );

  const place = txn ? txn.merchant?.trim() || txn.description : '';
  // How it counts: as income/spending, as a transfer between your own
  // accounts (never income or spending), or not at all.
  const transferCat = categories.find((k) => k.kind === 'transfer');
  const isTransfer = !!categoryId && categories.find((k) => k.id === categoryId)?.kind === 'transfer';
  const counts: 'normal' | 'transfer' | 'skip' = excluded ? 'skip' : isTransfer ? 'transfer' : 'normal';
  function setCounts(v: 'normal' | 'transfer' | 'skip') {
    setExcluded(v === 'skip');
    if (v === 'transfer' && transferCat) setCategoryId(transferCat.id);
    if (v !== 'transfer' && isTransfer) setCategoryId(null);
  }

  function excludePlace() {
    if (!txn) return;
    confirmAction(
      `Leave out all ${place}?`,
      `Every ${place} transaction, past and future, is left out of your budget and spending totals. You can undo this here anytime.`,
      'Leave out all',
      async () => {
        setPlaceBusy(true);
        try {
          const n = await excludePayee(txn.id);
          setPlaceExcluded(true);
          setExcluded(true);
          setPlaceNote(`${n} ${place} transaction${n === 1 ? '' : 's'} left out of the budget. New ones will be too.`);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          setPlaceBusy(false);
        }
      },
    );
  }

  async function includePlace() {
    if (!txn || !household) return;
    setPlaceBusy(true);
    try {
      const n = await includePayee(household.id, payeeKey(txn.merchant, txn.description));
      setPlaceExcluded(false);
      setExcluded(false);
      setPlaceNote(`${n} ${place} transaction${n === 1 ? '' : 's'} count in the budget again.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPlaceBusy(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      await updateTransaction(id, {
        category_id: categoryId,
        notes: notes || null,
        excluded,
        goal_id: goalId,
        reviewed: true,
      });
      if (makeRule && categoryId) await applyCategoryRule(id, categoryId);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  if (!txn) {
    return (
      <Screen>
        <ErrorText message={error} />
        {!error && <T variant="muted">Loading…</T>}
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <T variant="title" color={txn.amount > 0 ? c.positive : undefined}>
          {money(txn.amount)}
        </T>
        <T variant="heading">{txn.merchant || txn.description}</T>
        <T variant="muted">
          {txn.description} · {shortDate(txn.date)}
          {txn.status === 'pending' ? ' · Pending' : ''}
        </T>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="heading">Category</T>
          <Pressable accessibilityRole="button" onPress={() => router.push('/categories')}>
            <T variant="small" color={c.primary}>
              Manage
            </T>
          </Pressable>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
          {sorted.map((cat) => {
            const selected = cat.id === categoryId;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setCategoryId(selected ? null : cat.id)}
                accessibilityState={{ selected }}
                style={{
                  paddingVertical: 6,
                  paddingHorizontal: 12,
                  borderRadius: Radius.lg,
                  borderWidth: 1,
                  borderColor: selected ? cat.color : c.border,
                  backgroundColor: selected ? cat.color : 'transparent',
                }}>
                <T variant="small" color={selected ? '#fff' : c.text}>
                  {categoryEmoji(cat)} {cat.name}
                </T>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/categories/[id]', params: { id: 'new', assignTo: id } })}
            style={{
              paddingVertical: 6,
              paddingHorizontal: 12,
              borderRadius: Radius.lg,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: c.primary,
            }}>
            <T variant="small" color={c.primary}>
              ＋ New category
            </T>
          </Pressable>
        </View>
        {categoryId && categoryId !== originalCat && !isTransfer && (
          <Row style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>Always use this category for {place}</T>
              <T variant="small">Changes past {place} transactions too, and new ones as they come in.</T>
            </View>
            <Switch
              value={makeRule}
              onValueChange={setMakeRule}
              accessibilityLabel={`Always use this category for ${place}`}
            />
          </Row>
        )}
        {rule && (
          <Row style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
            <T variant="small" style={{ flex: 1 }}>
              📌 Rule: {place} always goes to {categories.find((k) => k.id === rule.category_id)?.name ?? 'a category'}.
            </T>
            <Pressable
              onPress={async () => {
                if (!household) return;
                await deleteCategoryRule(household.id, rule.payee_key);
                setRule(null);
              }}
              accessibilityRole="button"
              hitSlop={8}>
              <T variant="small" color={c.primary} style={{ fontWeight: '700' }}>
                Remove rule
              </T>
            </Pressable>
          </Row>
        )}
      </Card>

      <Card>
        <T variant="heading">How it counts</T>
        <Segmented
          options={[
            { value: 'normal', label: txn.amount > 0 ? 'Income' : 'Spending' },
            { value: 'transfer', label: '⇄ My transfer' },
            { value: 'skip', label: "Don't count" },
          ]}
          value={counts}
          onChange={setCounts}
        />
        <T variant="small">
          {counts === 'transfer'
            ? 'Money moving between your own accounts (or paying your card): never counted as income or spending.'
            : counts === 'skip'
              ? txn.amount > 0
                ? 'Left out of income (e.g. a refund, money from family, a loan).'
                : 'Left out of spending and budgets.'
              : txn.amount > 0
                ? 'Counts as income.'
                : 'Counts as spending in its category.'}
        </T>
      </Card>

      {goals.length > 0 ? (
        <Card>
          <T variant="heading">🎯 Toward a goal</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            <Chip label="None" selected={!goalId} onPress={() => setGoalId(null)} />
            {goals.map((g) => (
              <Chip
                key={g.id}
                label={`${g.emoji ?? '🎯'} ${g.name}`}
                selected={goalId === g.id}
                onPress={() => setGoalId(goalId === g.id ? null : g.id)}
              />
            ))}
          </View>
          <T variant="small">
            {goalId
              ? `${money(Math.abs(txn.amount))} counts toward this goal.`
              : 'E.g. a transfer to savings for a trip.'}
          </T>
        </Card>
      ) : (
        <Pressable
          onPress={() => router.push({ pathname: '/goal/[id]', params: { id: 'new' } })}
          accessibilityRole="button">
          <T variant="small" color={c.primary} style={{ fontWeight: '600' }}>
            🎯 Saving for something? Make a goal and mark this toward it ›
          </T>
        </Pressable>
      )}

      <Card>
        <Input placeholder="Notes" value={notes} onChangeText={setNotes} multiline />
      </Card>

      <ErrorText message={error} />
      <Button title="Save" onPress={save} loading={saving} />

      <Card>
        <T style={{ fontWeight: '600' }}>All {place} transactions</T>
        {placeExcluded ? (
          <>
            <T variant="small">🚫 Every {place} transaction is left out of your budget, including new ones.</T>
            <Button
              title={`Count ${place} in the budget again`}
              kind="secondary"
              onPress={includePlace}
              loading={placeBusy}
            />
          </>
        ) : (
          <>
            <T variant="small">
              Never want {place} in your budget? Leave out every one of them, now and in the future.
            </T>
            <Button title={`🚫 Leave out all ${place}`} kind="secondary" onPress={excludePlace} loading={placeBusy} />
          </>
        )}
        {placeNote && (
          <T variant="small" color={c.positive}>
            {placeNote}
          </T>
        )}
      </Card>
    </Screen>
  );
}
