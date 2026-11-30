import type { HealthSummaryDto } from "@fitr8/contracts";
import { Card, Text } from "@/components/ui";
import { makeStyles, radius, useColors } from "@/lib/theme";
import { HealthMetrics, sleepText } from "./metrics";
import { StepsWeekChart } from "./steps-week-chart";

/** The Health apps screen's numbers: the six tiles, then why recovery is what it is, last night and steps. */
export function HealthDetails({ s }: { s: HealthSummaryDto }) {
  return (
    <>
      <HealthMetrics s={s} />
      {s.recovery && <RecoveryCard recovery={s.recovery} />}
      {s.sleep && <SleepCard sleep={s.sleep} />}
      {s.steps && <StepsWeekCard steps={s.steps} />}
    </>
  );
}

function RecoveryCard({ recovery }: { recovery: NonNullable<HealthSummaryDto["recovery"]> }) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <Text variant="heading3">Why your recovery is {recovery.score}</Text>
      {recovery.reasons.map((r) => (
        <Text key={r} variant="bodySm" color={c.ink2}>
          • {r}
        </Text>
      ))}
      <Text variant="caption" color={c.ink3}>
        An estimate from sleep, resting heart rate and heart-rate variability against your own usual. Not medical
        advice.
      </Text>
    </Card>
  );
}

function SleepCard({ sleep }: { sleep: NonNullable<HealthSummaryDto["sleep"]> }) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <Text variant="heading3">Last night</Text>
      <Text variant="bodySm" color={c.ink2} tabular>
        {sleepText(sleep.asleepMinutes)} asleep of {sleepText(sleep.inBedMinutes)} in bed
      </Text>
      {(sleep.deepMinutes > 0 || sleep.remMinutes > 0) && (
        <Text variant="bodySm" color={c.ink2} tabular>
          Deep {sleepText(sleep.deepMinutes)} · REM {sleepText(sleep.remMinutes)} · Light{" "}
          {sleepText(sleep.lightMinutes)}
        </Text>
      )}
    </Card>
  );
}

/** Steps this week, touch a bar for its count (`StepsWeekChart`). */
function StepsWeekCard({ steps }: { steps: NonNullable<HealthSummaryDto["steps"]> }) {
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <Text variant="heading3">Steps this week</Text>
      <StepsWeekChart steps={steps} />
    </Card>
  );
}

/** Card at the v2 size (radius 20, 16 px padding), like the reference Profile cards. */
const useStyles = makeStyles(() => ({ card: { padding: 16, borderRadius: radius.card } }));
