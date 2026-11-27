import * as React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { BillItem, CurrencyCode, ID } from '../../../types';
import { formatMoney } from '../../../lib/money';
import { colors, radius, spacing, themed } from '../../../theme';
import { AppText } from '../../../ui';
import type { ItemRowView } from '../pickerLogic';
import { FaceStack } from './FaceStack';
import type { PersonView } from './personView';

export interface ItemRowProps {
  item: BillItem;
  currency: CurrencyCode;
  view: ItemRowView;
  people: Record<ID, PersonView>;
  onPress: (itemId: ID) => void;
}

const UNEVEN_PREFIX = 'Uneven · ';

/** One item in the By item list: name, who had it, price. Tapping opens the item's sheet. */
function ItemRowInner({ item, currency, view, people, onPress }: ItemRowProps) {
  const title = item.name.trim() || 'Untitled item';
  const warning = view.tone === 'warning';
  const uneven = view.tone === 'uneven';
  const badge =
    view.badge.kind === 'choose' ? (
      <View style={[styles.pill, styles.choose]}>
        <AppText variant="caption" weight="semibold" color={colors.warning}>
          Choose
        </AppText>
      </View>
    ) : view.badge.kind === 'everyone' ? (
      <View style={styles.pill}>
        <AppText variant="caption" weight="semibold" color={colors.primaryDark} style={styles.pillText}>
          Everyone
        </AppText>
      </View>
    ) : (
      <FaceStack ids={view.badge.ids} people={people} size={24} max={4} ringColor={uneven ? colors.primarySoft : colors.card} />
    );

  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formatMoney(item.amount, currency)}. ${view.caption}. Tap to change`}
      style={({ pressed }) => [styles.row, warning && styles.warn, uneven && styles.uneven, pressed && styles.pressed]}
      testID={`item-row-${item.id}`}
    >
      <View style={styles.body}>
        <AppText weight="semibold" numberOfLines={1}>
          {item.quantity > 1 ? <AppText weight="bold" color={colors.primaryDark}>{`${item.quantity}× `}</AppText> : null}
          {title}
        </AppText>
        <AppText
          variant="caption"
          numberOfLines={1}
          weight={warning ? 'semibold' : 'regular'}
          color={warning ? colors.warning : colors.textMuted}
        >
          {uneven && view.caption.indexOf(UNEVEN_PREFIX) === 0 ? (
            <>
              <AppText variant="caption" weight="bold" color={colors.primaryDark}>
                Uneven
              </AppText>
              {` · ${view.caption.slice(UNEVEN_PREFIX.length)}`}
            </>
          ) : (
            view.caption
          )}
        </AppText>
      </View>
      {badge}
      <AppText weight="semibold" align="right" style={styles.price}>
        {formatMoney(item.amount, currency)}
      </AppText>
    </Pressable>
  );
}

export const ItemRow = React.memo(ItemRowInner);

const styles = themed((colors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  warn: { backgroundColor: colors.warningSoft },
  uneven: { backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.6 },
  body: { flex: 1, minWidth: 0, gap: 1 },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  pillText: { fontSize: 11 },
  choose: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.warning },
  price: { minWidth: 64 },
}));
