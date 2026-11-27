import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { CurrencyCode, ID, ItemizedBill, Minor } from '../../../types';
import { formatMoney } from '../../../lib/money';
import { colors, radius, spacing, themed } from '../../../theme';
import { AppText, Avatar, Button, Card, Divider, Icon, Stepper } from '../../../ui';
import { itemShares } from '../itemizedEditor';
import { itemCountFor, personRowView } from '../pickerLogic';
import type { PersonView } from './personView';

export interface ByPersonViewProps {
  bill: ItemizedBill;
  currency: CurrencyCode;
  /** The people on the bill, in order. */
  participants: PersonView[];
  participantIds: ID[];
  names: Record<ID, string>;
  /** Item id → person id → their part (BillSummary.itemAmounts). */
  itemAmounts: Record<ID, Record<ID, Minor>>;
  currentId: ID;
  /** People already gone through: they get a ✓ instead of their item count. */
  visited: ID[];
  onSelect: (personId: ID) => void;
  onToggle: (itemId: ID) => void;
  onPortions: (itemId: ID, portions: number) => void;
  /** Opens the item's sheet; `unequal` opens it on Unequally. */
  onOpenItem: (itemId: ID, unequal: boolean) => void;
  onAddItem: () => void;
}

const FACE = 40;
const FACE_GAP = spacing.md;
const FACE_WIDTH = 52;

/** By person: pick someone at the top, then tick what they had. */
export function ByPersonView({
  bill,
  currency,
  participants,
  participantIds,
  names,
  itemAmounts,
  currentId,
  visited,
  onSelect,
  onToggle,
  onPortions,
  onOpenItem,
  onAddItem,
}: ByPersonViewProps) {
  const scroller = React.useRef<ScrollView>(null);
  const current = participants.find((p) => p.id === currentId);
  const index = participants.findIndex((p) => p.id === currentId);

  // Keep the picked face in view as Next walks through a big group.
  React.useEffect(() => {
    if (index < 0) return;
    scroller.current?.scrollTo({ x: Math.max(0, (index - 2) * (FACE_WIDTH + FACE_GAP)), animated: true });
  }, [index]);

  const unassigned = bill.items.filter((item) => Object.keys(item.shares).every((id) => !(item.shares[id] > 0)));
  const label = current?.label ?? 'them';

  return (
    <View style={styles.wrap}>
      <AppText variant="caption" weight="semibold" style={styles.cap}>
        {`WHAT DID ${label.toUpperCase()} HAVE?`}
      </AppText>
      <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.faces}>
        {participants.map((p) => {
          const on = p.id === currentId;
          const done = !on && visited.indexOf(p.id) >= 0;
          const count = itemCountFor(bill, p.id);
          return (
            <Pressable
              key={p.id}
              onPress={() => onSelect(p.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${p.name}, ${count} ${count === 1 ? 'item' : 'items'}${done ? ', done' : ''}`}
              style={({ pressed }) => [styles.face, pressed && styles.pressed]}
              testID={`person-tab-${p.id}`}
            >
              <View style={[styles.ring, on && styles.ringOn]}>
                <Avatar name={p.avatarName} color={p.color} size={FACE} />
              </View>
              <AppText variant="caption" weight={on ? 'bold' : 'regular'} color={on ? colors.text : colors.textMuted} numberOfLines={1}>
                {p.label}
              </AppText>
              <View style={[styles.badge, (on || done) && styles.badgeOn]}>
                {done ? (
                  <Icon name="checkmark" size={11} color={colors.onPrimaryFill} />
                ) : (
                  <AppText weight="bold" color={on ? colors.onPrimaryFill : colors.textMuted} style={styles.badgeText}>
                    {count}
                  </AppText>
                )}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {unassigned.length > 0 ? (
        <Pressable
          onPress={() => onOpenItem(unassigned[0].id, false)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.warnBox, pressed && styles.pressed]}
        >
          <AppText variant="caption" color={colors.text} style={styles.flex} numberOfLines={2}>
            <AppText variant="caption" weight="bold" color={colors.warning}>
              {unassigned.length === 1 ? '1 item has no one yet: ' : `${unassigned.length} items have no one yet: `}
            </AppText>
            {unassigned.map((i) => i.name.trim() || 'Untitled item').join(', ')}
          </AppText>
          <View style={styles.choose}>
            <AppText variant="caption" weight="semibold" color={colors.warning}>
              Choose
            </AppText>
          </View>
        </Pressable>
      ) : null}

      <Card padded={false} style={styles.list}>
        {bill.items.map((item, i) => {
          const view = personRowView(item, currentId, participantIds, names);
          const title = item.name.trim() || 'Untitled item';
          const mine = view.has ? itemAmounts[item.id]?.[currentId] ?? itemShares(item).find((s) => s.personId === currentId)?.amount ?? 0 : 0;
          let caption: string;
          if (view.has && view.countable) caption = `${formatMoney(mine, currency)} · ${view.given ?? view.who}`;
          else if (view.portionsNote) caption = `${view.portionsNote} · ${view.who}`;
          else if (view.countable && view.given) caption = view.who === 'No one yet' ? view.given : `${view.who} · ${view.given}`;
          else caption = view.who;
          const warn = view.tone === 'warning';
          return (
            <View key={item.id}>
              {i > 0 ? <Divider /> : null}
              <View style={[styles.row, warn && styles.rowWarn]}>
                <Pressable
                  onPress={() => onToggle(item.id)}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: view.has }}
                  accessibilityLabel={`${current?.name ?? 'This person'} had ${title}`}
                  style={[styles.check, view.has && styles.checkOn]}
                  testID={`person-item-${item.id}`}
                >
                  {view.has ? <Icon name="checkmark" size={16} color={colors.onPrimaryFill} /> : null}
                </Pressable>
                <Pressable
                  onPress={() => onOpenItem(item.id, false)}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}. ${caption}. Tap to change the item`}
                  style={({ pressed }) => [styles.body, pressed && styles.pressed]}
                >
                  <AppText weight="semibold" numberOfLines={2}>
                    {item.quantity > 1 ? <AppText weight="bold" color={colors.primaryDark}>{`${item.quantity}× `}</AppText> : null}
                    {title}
                  </AppText>
                  <AppText variant="caption" numberOfLines={2} weight={warn ? 'semibold' : 'regular'} color={warn ? colors.warning : colors.textMuted}>
                    {caption}
                  </AppText>
                </Pressable>
                {view.has && view.countable ? (
                  <Stepper
                    value={view.portions}
                    min={0}
                    max={item.quantity * 9}
                    onChange={(n) => onPortions(item.id, n)}
                    accessibilityLabel={`How many ${title} ${current?.name ?? 'this person'} had`}
                  />
                ) : (
                  <Pressable
                    onPress={() => (view.has ? onOpenItem(item.id, true) : onToggle(item.id))}
                    accessibilityRole="button"
                    accessibilityLabel={view.has ? `${formatMoney(mine, currency)}. Change portions` : `${formatMoney(item.amount, currency)}. Add ${title}`}
                    style={({ pressed }) => [styles.amount, pressed && styles.pressed]}
                  >
                    <AppText weight={view.has ? 'semibold' : 'regular'} color={view.has ? colors.text : colors.textFaint} align="right">
                      {formatMoney(view.has ? mine : item.amount, currency)}
                    </AppText>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
        {bill.items.length > 0 ? <Divider /> : null}
        <Pressable onPress={onAddItem} accessibilityRole="button" style={({ pressed }) => [styles.addRow, pressed && styles.pressed]} testID="person-add-item">
          <Icon name="add-circle-outline" size={20} color={colors.primaryDark} />
          <AppText weight="semibold" color={colors.primaryDark}>
            Add item
          </AppText>
        </Pressable>
      </Card>
    </View>
  );
}

export interface PersonFooterProps {
  person: PersonView | undefined;
  itemCount: number;
  subtotal: Minor;
  currency: CurrencyCode;
  /** The next person's short name, or null on the last person. */
  nextLabel: string | null;
  onNext: () => void;
  onFinish: () => void;
}

/** Bottom bar in By person: this person's items so far, then Next or Finish. */
export function PersonFooter({ person, itemCount, subtotal, currency, nextLabel, onNext, onFinish }: PersonFooterProps) {
  return (
    <View style={styles.footer}>
      <View style={styles.flex}>
        <AppText weight="semibold" numberOfLines={1}>
          {`${person?.label ?? 'Someone'} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
        </AppText>
        <AppText variant="caption" numberOfLines={1}>
          <AppText variant="caption" weight="semibold" color={colors.text}>
            {formatMoney(subtotal, currency)}
          </AppText>
          {' before tax'}
        </AppText>
      </View>
      {nextLabel ? (
        <Button title={`Next: ${nextLabel} ›`} onPress={onNext} testID="person-next" />
      ) : (
        <Button title="Finish" icon="checkmark" onPress={onFinish} testID="person-finish" />
      )}
    </View>
  );
}

const styles = themed((colors) => StyleSheet.create({
  wrap: { gap: spacing.md },
  cap: { letterSpacing: 0.6 },
  faces: { gap: FACE_GAP, paddingTop: spacing.xs, paddingRight: spacing.lg },
  face: { width: FACE_WIDTH, alignItems: 'center', gap: spacing.xs },
  ring: { borderRadius: (FACE + 6) / 2, padding: 1, borderWidth: 2, borderColor: 'transparent' },
  ringOn: { borderColor: colors.accentLine },
  badge: {
    position: 'absolute',
    top: -4,
    right: 0,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeOn: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  badgeText: { fontSize: 10 },
  pressed: { opacity: 0.6 },
  flex: { flex: 1, minWidth: 0 },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning,
    backgroundColor: colors.warningSoft,
  },
  choose: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.warning },
  list: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 58, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  rowWarn: { backgroundColor: colors.warningSoft },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  body: { flex: 1, minWidth: 0, gap: 1, minHeight: 44, justifyContent: 'center' },
  amount: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
}));
