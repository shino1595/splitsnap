import * as React from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import type { ID } from '../../../types';
import { colors, radius, spacing, themed } from '../../../theme';
import { AppText, Avatar, Button, Icon, IconButton, Sheet } from '../../../ui';
import { FaceStack } from './FaceStack';
import type { PersonView } from './personView';

export interface BillPeopleLineProps {
  /** The people on the bill, in order. */
  participants: PersonView[];
  peopleById: Record<ID, PersonView>;
  onPress: () => void;
}

/** "9 people" with their faces, above the items. Tapping it changes who is on the bill. */
export function BillPeopleLine({ participants, peopleById, onPress }: BillPeopleLineProps) {
  const [hint, setHint] = React.useState(false);
  const n = participants.length;
  return (
    <View style={styles.wrap}>
      <View style={styles.line}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`Splitting between ${n === 1 ? '1 person' : `${n} people`}. Change who is on this bill`}
          style={({ pressed }) => [styles.who, pressed && styles.pressed]}
          testID="bill-people"
        >
          <FaceStack ids={participants.map((p) => p.id)} people={peopleById} size={26} max={8} ringColor={colors.background} />
          <AppText weight="semibold">{n === 1 ? '1 person' : `${n} people`}</AppText>
          <Icon name="chevron-forward" size={16} color={colors.textFaint} />
        </Pressable>
        <IconButton icon="information-circle-outline" onPress={() => setHint((h) => !h)} accessibilityLabel="How item splits work" color={colors.primary} />
      </View>
      {hint ? (
        <View style={styles.hint}>
          <Icon name="sparkles-outline" size={16} color={colors.primaryDark} />
          <AppText variant="caption" color={colors.text} style={styles.flex}>
            Tap an item to choose who had it, or switch to By person to go through people one at a time. New items start with
            everyone. Tap the people above if someone wasn't at the meal.
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

// react-native-web colours the "on" thumb with its own teal unless given activeThumbColor (web-only prop).
const webThumbProps = (): object => (Platform.OS === 'web' ? { activeThumbColor: colors.white } : {});

export interface BillPeopleSheetProps {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  /** Everyone who can be on the bill: the group's members, or the expense's people. */
  candidates: PersonView[];
  onBill: ID[];
  onToggle: (id: ID, on: boolean) => void;
  /** Adds someone new (expenses outside a group). */
  onAddPerson?: () => void;
}

/** "Who is on this bill?": switch off anyone who wasn't at the meal, so Everyone and crews leave them out. */
export function BillPeopleSheet({ visible, onClose, onClosed, candidates, onBill, onToggle, onAddPerson }: BillPeopleSheetProps) {
  const count = candidates.filter((p) => onBill.indexOf(p.id) >= 0).length;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      title="Who is on this bill?"
      testID="bill-people-sheet"
      footer={
        <View style={styles.footer}>
          <AppText variant="caption" weight="semibold" color={colors.textMuted} style={styles.flex}>
            {`${count} of ${candidates.length} on this bill`}
          </AppText>
          <Button title="Done" size="sm" onPress={onClose} />
        </View>
      }
    >
      {candidates.map((p) => {
        const on = onBill.indexOf(p.id) >= 0;
        // Someone has to stay on the bill.
        const locked = on && count <= 1;
        return (
          <View key={p.id} style={styles.row}>
            <Pressable
              onPress={() => !locked && onToggle(p.id, !on)}
              style={styles.rowText}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <View style={!on && styles.faded}>
                <Avatar name={p.avatarName} color={p.color} size={32} />
              </View>
              <View style={styles.flex}>
                <AppText color={on ? colors.text : colors.textMuted} numberOfLines={1}>
                  {p.name}
                </AppText>
                {!on ? (
                  <AppText variant="caption" weight="semibold" color={colors.warning}>
                    Not at this meal
                  </AppText>
                ) : null}
              </View>
            </Pressable>
            <Switch
              value={on}
              onValueChange={(v) => onToggle(p.id, v)}
              disabled={locked}
              accessibilityLabel={`${p.name} is on this bill`}
              testID={`bill-person-${p.id}`}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? (on ? colors.white : colors.switchThumbOff) : undefined}
              ios_backgroundColor={colors.border}
              {...webThumbProps()}
            />
          </View>
        );
      })}
      {onAddPerson ? (
        <Pressable onPress={onAddPerson} accessibilityRole="button" style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <View style={styles.addCircle}>
            <Icon name="add" size={20} color={colors.primaryDark} />
          </View>
          <AppText weight="semibold" color={colors.primaryDark}>
            Add a person
          </AppText>
        </Pressable>
      ) : null}
      <AppText variant="caption" style={styles.note}>
        Everyone and every crew leave out anyone switched off, on every item of this bill.
      </AppText>
    </Sheet>
  );
}

const styles = themed((colors) => StyleSheet.create({
  wrap: { gap: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  pressed: { opacity: 0.6 },
  hint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  flex: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  rowText: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  faded: { opacity: 0.4 },
  add: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  addCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { marginTop: spacing.sm },
}));
