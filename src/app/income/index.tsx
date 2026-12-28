// Paychecks: your pay schedules (found from deposits or added by you) and
// your commission estimate.
import { IncomeView } from '@/components/plan-views';
import { ErrorText, Screen } from '@/components/ui';
import { useHouseholdData } from '@/lib/household-data';

export default function Income() {
  const { data, loading, error, reload } = useHouseholdData();
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText message={error} />
      <IncomeView data={data} reload={reload} />
    </Screen>
  );
}
