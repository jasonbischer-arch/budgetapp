// A savings goal: name, target, date, what's saved so far, and the
// transactions you marked as going toward it (mark them on any transaction).
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Divider, ErrorText, Input, ProgressBar, Row, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { deleteGoal, fetchGoals, fetchGoalTransactions, Goal, saveGoal } from '@/lib/data';
import { money, shortDate } from '@/lib/format';
import { daysBetween, today } from '@/lib/schedule';

const EMOJIS = ['🎯', '🏖️', '🚗', '🏠', '🛟', '🎓', '💍', '🎄', '👶', '💻'];
const num = (s: string) => {
  const n = Number(s.replace(/[^0-9.]/g, ''));
  return s.trim() === '' || !Number.isFinite(n) ? null : n;
};

export default function GoalEditor() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { household } = useAuth();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [txns, setTxns] = useState<Awaited<ReturnType<typeof fetchGoalTransactions>>>([]);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🎯');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [start, setStart] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const [goals, list] = await Promise.all([fetchGoals(), fetchGoalTransactions(id)]);
      const g = goals.find((x) => x.id === id);
      if (!g) return setError('Goal not found');
      setGoal(g);
      setTxns(list);
      setName(g.name);
      setEmoji(g.emoji ?? '🎯');
      setTarget(String(g.target));
      setDate(g.target_date ?? '');
      setStart(g.starting_amount ? String(g.starting_amount) : '');
    })().catch((e) => setError(String(e)));
  }, [id, isNew]);

  const targetN = num(target);
  const dateOk = date.trim() === '' || /^\d{4}-\d{2}-\d{2}$/.test(date.trim());
  const valid = name.trim().length > 0 && targetN != null && targetN > 0 && dateOk;
  const saved = goal?.saved ?? num(start) ?? 0;
  const left = Math.max(0, (targetN ?? 0) - saved);
  const monthsLeft = dateOk && date.trim() ? Math.max(1, Math.round(daysBetween(today(), date.trim()) / 30.44)) : null;

  async function save() {
    if (!household || !valid) return;
    setSaving(true);
    setError(null);
    try {
      await saveGoal(household.id, {
        id: isNew ? undefined : id,
        name: name.trim(),
        emoji,
        target: targetN!,
        target_date: date.trim() || null,
        starting_amount: num(start) ?? 0,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  function remove() {
    confirmAction('Delete this goal?', 'Transactions marked toward it stay, just unmarked.', 'Delete', async () => {
      try {
        await deleteGoal(id);
        router.back();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'New goal' : 'Goal' }} />
      {!isNew && goal && (
        <Card>
          <T variant="heading">
            {goal.emoji ?? '🎯'} {goal.name}
          </T>
          <ProgressBar value={goal.saved / goal.target} color={c.saveColor} />
          <T>
            {money(goal.saved)} of {money(goal.target)} · {Math.round(Math.min(1, goal.saved / goal.target) * 100)}%
          </T>
          {left > 0 && monthsLeft && (
            <T variant="small">
              Save {money(left / monthsLeft)} a month to reach it by {shortDate(date.trim())}.
            </T>
          )}
        </Card>
      )}

      <Card>
        <T variant="small" style={{ fontWeight: '700' }}>
          What are you saving for?
        </T>
        <Input value={name} onChangeText={setName} placeholder="e.g. Emergency fund, Disney trip" />
        <Row style={{ flexWrap: 'wrap', gap: Spacing.sm }}>
          {EMOJIS.map((e) => (
            <Pressable
              key={e}
              onPress={() => setEmoji(e)}
              accessibilityRole="button"
              accessibilityState={{ selected: e === emoji }}
              style={{
                padding: 6,
                borderRadius: 10,
                borderWidth: 2,
                borderColor: e === emoji ? c.primary : 'transparent',
              }}>
              <T style={{ fontSize: 22 }}>{e}</T>
            </Pressable>
          ))}
        </Row>
        <T variant="small" style={{ fontWeight: '700' }}>
          Target amount
        </T>
        <Input value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="e.g. 5000" />
        <T variant="small" style={{ fontWeight: '700' }}>
          By (optional, YYYY-MM-DD)
        </T>
        <Input value={date} onChangeText={setDate} placeholder="e.g. 2027-06-01" autoCapitalize="none" />
        {!dateOk && (
          <T variant="small" color={c.negative}>
            Use the format 2027-06-01.
          </T>
        )}
        <T variant="small" style={{ fontWeight: '700' }}>
          Already saved (optional)
        </T>
        <Input value={start} onChangeText={setStart} keyboardType="decimal-pad" placeholder="e.g. 1000" />
        <T variant="small">
          To add to a goal, open a transaction (like a transfer to savings) and choose this goal.
        </T>
      </Card>

      <ErrorText message={error} />
      <Button title="Save" onPress={save} loading={saving} disabled={!valid} />
      {!isNew && <Button title="Delete goal" kind="danger" onPress={remove} />}

      {!isNew && (
        <Card style={{ paddingVertical: 4 }}>
          <T variant="heading" style={{ paddingTop: Spacing.sm }}>
            Toward this goal ({txns.length})
          </T>
          {txns.length === 0 && (
            <T variant="muted" style={{ paddingBottom: Spacing.sm }}>
              Nothing marked yet.
            </T>
          )}
          {txns.map((t, i) => (
            <View key={t.id}>
              {i > 0 && <Divider />}
              <Pressable
                onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: t.id } })}
                style={({ pressed }) => [{ paddingVertical: 10 }, pressed && { opacity: 0.6 }]}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flexShrink: 1 }}>
                    <T numberOfLines={1}>{t.merchant || t.description}</T>
                    <T variant="small">{shortDate(t.date)}</T>
                  </View>
                  <T variant="money" color={c.saveColor}>
                    +{money(Math.abs(Number(t.amount)))}
                  </T>
                </Row>
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
