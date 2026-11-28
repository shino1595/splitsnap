import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { BillItem, Crew, CurrencyCode, ID, ItemizedBill } from '../../../types';
import { newBillItem } from '../../../lib/itemized';
import { currencyInfo, formatMoney, limitDecimals, minorToInputText } from '../../../lib/money';
import { CREW_NAME_MAX, CREW_NAME_SUGGESTIONS, crewChip, crewOnBill } from '../../../lib/crews';
import { colors, radius, spacing, themed } from '../../../theme';
import { AppText, Avatar, Button, Chip, Icon, SegmentedControl, Sheet, Stepper, TextField } from '../../../ui';
import {
  applyItemFields,
  applyValidItemFields,
  hasUnequalPortions,
  ITEM_NAME_MAX,
  itemShares,
  NO_SHARERS_ERROR,
  parseItemFields,
  parseQuantity,
  portionsHint,
  unitPriceCaption,
} from '../itemizedEditor';
import type { ItemFields } from '../itemizedEditor';
import { equalShares, joinNames, piecesGiven, sharersAbove } from '../pickerLogic';
import { FaceStack } from './FaceStack';
import type { PersonView } from './personView';

/** What the sheet is open for. `key` changes on every opening, so each one starts fresh. */
export type ItemSheetTarget = { kind: 'edit'; itemId: ID; unequal?: boolean; key: number } | { kind: 'new'; key: number };

export interface ItemSheetProps {
  /** null = closed. */
  target: ItemSheetTarget | null;
  bill: ItemizedBill;
  currency: CurrencyCode;
  /** Everyone who can be ticked, in the bill's order. */
  people: PersonView[];
  peopleById: Record<ID, PersonView>;
  /** The people on the expense ("Everyone"). */
  participantIds: ID[];
  names: Record<ID, string>;
  /** The group's crews; empty outside a group. */
  crews: Crew[];
  /** Saves a crew and returns its id; null where crews can't be saved (no group). */
  onSaveCrew: ((name: string, memberIds: ID[]) => ID) | null;
  onChange: (item: BillItem) => void;
  onAdd: (item: BillItem) => void;
  onDelete: (itemId: ID) => void;
  onClose: () => void;
}

/** A search box above the people when the group is this big. */
const SEARCH_FROM = 13;
const BLANK: ItemFields = { name: '', qty: '1', amount: '' };

function positive(shares: Record<ID, number>): Record<ID, number> {
  const out: Record<ID, number> = {};
  for (const id of Object.keys(shares)) if (shares[id] > 0) out[id] = shares[id];
  return out;
}

function sameItem(a: BillItem, b: BillItem): boolean {
  if (a.name !== b.name || a.quantity !== b.quantity || a.amount !== b.amount) return false;
  const ka = Object.keys(a.shares);
  const kb = Object.keys(b.shares);
  return ka.length === kb.length && ka.every((k) => a.shares[k] === b.shares[k]);
}

/**
 * The sheet for one item (By item and By person both open it): the item's name, quantity and
 * price, who had it (grid, Everyone, Same as above, crews) and, under Unequally, portions.
 */
export function ItemSheet(props: ItemSheetProps) {
  const last = React.useRef<ItemSheetTarget | null>(props.target);
  if (props.target) last.current = props.target;
  const shown = props.target ?? last.current;
  if (!shown) return null;
  const item = shown.kind === 'edit' ? props.bill.items.find((i) => i.id === shown.itemId) ?? null : null;
  if (shown.kind === 'edit' && !item && props.target) return null;
  return <ItemSheetBody key={shown.key} {...props} visible={!!props.target} shown={shown} item={item} />;
}

interface BodyProps extends ItemSheetProps {
  visible: boolean;
  shown: ItemSheetTarget;
  item: BillItem | null;
}

function ItemSheetBody({
  visible,
  shown,
  item: openedItem,
  bill,
  currency,
  people,
  peopleById,
  participantIds,
  names,
  crews,
  onSaveCrew,
  onChange,
  onAdd,
  onDelete,
  onClose,
}: BodyProps) {
  const isNew = shown.kind === 'new';
  // The item as it was when the sheet opened (it stays put while the sheet fades out after a delete).
  const opened = React.useRef(openedItem).current;
  const [fields, setFields] = React.useState<ItemFields>(() =>
    opened ? { name: opened.name, qty: String(opened.quantity || 1), amount: minorToInputText(opened.amount, currency) } : BLANK,
  );
  const [shares, setShares] = React.useState<Record<ID, number>>(() => (opened ? { ...opened.shares } : equalShares(participantIds)));
  const [unequal, setUnequal] = React.useState(() => !!opened && ((shown.kind === 'edit' && !!shown.unequal) || hasUnequalPortions(opened)));
  const [pickedCrew, setPickedCrew] = React.useState<ID | null>(null);
  const [crewName, setCrewName] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [addingOthers, setAddingOthers] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [round, setRound] = React.useState(0);
  const [gridWidth, setGridWidth] = React.useState(0);

  // Keeps the field being typed in on screen: the sheet shrinks above the keyboard, so a field
  // lower down is scrolled to the top of what is left.
  const scrollRef = React.useRef<ScrollView>(null);
  const searchY = React.useRef(0);
  const reveal = (y: number) => scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.sm), animated: true });

  const { symbol, decimals } = currencyInfo(currency);
  const order = people.map((p) => p.id);
  const extra = Object.keys(shares).filter((id) => shares[id] > 0 && order.indexOf(id) < 0);
  const sharers = order.concat(extra).filter((id) => (shares[id] ?? 0) > 0);
  const qty = parseQuantity(fields.qty) ?? opened?.quantity ?? 1;
  const parsed = parseItemFields(fields, currency).value;
  const base: BillItem = opened ?? { id: 'new', name: '', quantity: 1, amount: 0, shares: {} };
  const working: BillItem = { ...base, name: parsed?.name ?? base.name, quantity: qty, amount: parsed?.amount ?? base.amount, shares: positive(shares) };
  const parts = working.amount > 0 ? itemShares(working) : [];
  const partOf = (id: ID) => parts.find((p) => p.personId === id)?.amount ?? 0;
  const title = fields.name.trim() || (isNew ? 'the new item' : 'this item');
  const above = sharersAbove(bill, opened ? opened.id : null);
  const allTicked = participantIds.length > 0 && participantIds.every((id) => sharers.indexOf(id) >= 0) && sharers.length === participantIds.length;
  const unitCaption = unitPriceCaption(working, currency);
  const others = people.filter((p) => sharers.indexOf(p.id) < 0);
  const crewMatches = crews.some((c) => crewChip(c, sharers, participantIds, names, false).selected);

  const edit = (next: ItemFields) => {
    setFields(next);
    if (error && error !== NO_SHARERS_ERROR) setError(null);
  };
  const pick = (next: Record<ID, number>, crewId: ID | null = null) => {
    setShares(next);
    setPickedCrew(crewId);
    if (error === NO_SHARERS_ERROR) setError(null);
  };
  const toggle = (id: ID) => {
    const next = { ...shares };
    if ((next[id] ?? 0) > 0) delete next[id];
    else next[id] = 1;
    setShares(next);
    if (error === NO_SHARERS_ERROR) setError(null);
  };
  const setPortion = (id: ID, n: number) => {
    const next = { ...shares };
    if (n > 0) next[id] = n;
    else delete next[id];
    setShares(next);
  };
  const splitEqually = () => {
    setShares(equalShares(sharers));
    setUnequal(false);
  };

  const saveCrew = () => {
    if (!onSaveCrew || crewName === null || !crewName.trim() || sharers.length === 0) return;
    const id = onSaveCrew(crewName, sharers);
    setCrewName(null);
    setPickedCrew(id);
  };

  const finishEdit = () => {
    if (!opened) return;
    const result = applyItemFields({ ...opened, shares: positive(shares) }, fields, currency);
    if (!result.item) {
      setError(result.error);
      return;
    }
    if (!sameItem(result.item, opened)) onChange(result.item);
    onClose();
  };

  const add = (keepOpen: boolean) => {
    const { value, error: fieldError } = parseItemFields(fields, currency);
    if (!value) {
      setError(fieldError);
      return;
    }
    if (sharers.length === 0) {
      setError(NO_SHARERS_ERROR);
      return;
    }
    onAdd(newBillItem(value.name, value.amount, value.quantity, positive(shares)));
    if (!keepOpen) {
      onClose();
      return;
    }
    setFields(BLANK);
    setShares(equalShares(participantIds));
    setUnequal(false);
    setPickedCrew(null);
    setCrewName(null);
    setAddingOthers(false);
    setError(null);
    setRound((n) => n + 1);
  };

  // Closing with the cross or the backdrop keeps what is valid; a new item is only added with its buttons.
  const close = () => {
    if (opened && !confirmDelete) {
      const next = applyValidItemFields({ ...opened, shares: positive(shares) }, fields, currency, opened);
      if (!sameItem(next, opened)) onChange(next);
    }
    onClose();
  };

  const remove = () => {
    if (!opened) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    onDelete(opened.id);
    onClose();
  };

  // ---------- Footer ----------

  let caption: string;
  let warn = false;
  if (sharers.length === 0) {
    caption = 'Pick who had it';
    warn = true;
  } else if (unequal && hasUnequalPortions(working)) {
    caption = `${sharers.length} people · uneven`;
  } else if (sharers.length === 1) {
    caption = `Only ${names[sharers[0]] ?? 'one person'}`;
  } else if (parts.length > 0) {
    const min = Math.min(...parts.map((p) => p.amount));
    const exact = parts.every((p) => p.amount === min);
    caption = `${sharers.length} people · ${exact ? '' : '≈ '}${formatMoney(min, currency)} each`;
  } else {
    caption = `${sharers.length} people`;
  }

  const footer = (
    <View style={styles.footer}>
      {error ? (
        <AppText variant="caption" weight="semibold" color={colors.danger}>
          {error}
        </AppText>
      ) : null}
      <View style={styles.footerRow}>
        <AppText variant="caption" weight="semibold" color={warn ? colors.warning : colors.textMuted} style={styles.flex} numberOfLines={2}>
          {caption}
        </AppText>
        {isNew ? (
          <>
            <Button title="Add & next" variant="secondary" size="sm" onPress={() => add(true)} testID="sheet-add-next" />
            <Button title="Add item" size="sm" onPress={() => add(false)} testID="sheet-add" />
          </>
        ) : (
          <Button title="Done" size="sm" onPress={finishEdit} testID="sheet-done" />
        )}
      </View>
    </View>
  );

  // ---------- People ----------

  const q = search.trim().toLowerCase();
  const visiblePeople = q ? people.filter((p) => p.name.toLowerCase().indexOf(q) >= 0 || p.label.toLowerCase().indexOf(q) >= 0) : people;
  const tileWidth = gridWidth > 0 ? Math.floor((gridWidth - 2 * spacing.sm) / 3) : undefined;
  const pieces = piecesGiven(working);
  const hint = portionsHint(working);

  const quickPicks = (
    <View style={styles.chips}>
      {/* Tapping a filled Everyone again clears it, like Clear, so a few people can be picked. */}
      <Chip
        label="Everyone"
        small
        selected={allTicked}
        onPress={() => pick(allTicked ? {} : equalShares(participantIds))}
        accessibilityLabel={allTicked ? 'Everyone, tap to clear' : 'Everyone'}
        testID="sheet-everyone"
      />
      {sharers.length > 0 ? (
        <Chip
          label="Clear"
          small
          onPress={() => pick({})}
          left={<Icon name="close" size={14} color={colors.primaryDark} style={styles.chipIcon} />}
          accessibilityLabel="Clear everyone, then tap who had it"
          testID="sheet-clear"
        />
      ) : null}
      {above ? (
        <Chip
          label="Same as above"
          small
          onPress={() => pick(equalShares(above))}
          left={<Icon name="arrow-undo-outline" size={14} color={colors.primaryDark} style={styles.chipIcon} />}
          testID="sheet-same-above"
        />
      ) : null}
      {crews.map((crew) => {
        if (crewOnBill(crew, participantIds).length === 0) return null;
        const chip = crewChip(crew, sharers, participantIds, names, pickedCrew === crew.id);
        return (
          <Chip
            key={crew.id}
            label={chip.label}
            small
            selected={chip.selected}
            onPress={() => pick(equalShares(crewOnBill(crew, participantIds)), crew.id)}
            left={<Icon name="star" size={12} color={chip.selected ? colors.onPrimaryFill : colors.primary} style={styles.chipIcon} />}
            style={chip.changed ? styles.changedChip : undefined}
            accessibilityLabel={`Crew ${crew.name}${chip.changed ? `, changed: ${chip.label}` : ''}`}
          />
        );
      })}
      {onSaveCrew && sharers.length >= 2 && crewName === null && !crewMatches ? (
        <Chip
          label="Save as crew"
          small
          onPress={() => setCrewName('')}
          left={<Icon name="add" size={14} color={colors.primaryDark} style={styles.chipIcon} />}
          testID="sheet-save-crew"
        />
      ) : null}
    </View>
  );

  const crewForm =
    crewName !== null ? (
      <View style={styles.crewBox} onLayout={(e) => reveal(e.nativeEvent.layout.y)}>
        <View style={styles.crewHead}>
          <FaceStack ids={sharers} people={peopleById} size={24} max={6} ringColor={colors.background} />
          <AppText variant="caption" style={styles.flex} numberOfLines={2}>
            {joinNames(sharers, names)}
          </AppText>
        </View>
        <TextField
          label="Crew name"
          value={crewName}
          onChangeText={setCrewName}
          placeholder="e.g. Veg crew"
          maxLength={CREW_NAME_MAX}
          autoFocus
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={saveCrew}
          testID="crew-name"
        />
        <View style={styles.chips}>
          {CREW_NAME_SUGGESTIONS.map((s) => (
            <Chip key={s} label={s} small selected={crewName === s} onPress={() => setCrewName(s)} />
          ))}
        </View>
        <AppText variant="caption">Saved in this group, on this phone. It shows as a quick pick on every bill in the group.</AppText>
        <View style={styles.crewActions}>
          <Button title="Cancel" variant="ghost" size="sm" onPress={() => setCrewName(null)} />
          <Button title="Save crew" size="sm" onPress={saveCrew} disabled={!crewName.trim()} testID="crew-save" />
        </View>
      </View>
    ) : null;

  const grid = (
    <View style={styles.grid} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
      {visiblePeople.map((p) => {
        const on = (shares[p.id] ?? 0) > 0;
        return (
          <Pressable
            key={p.id}
            onPress={() => toggle(p.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${p.name} had ${title}`}
            style={({ pressed }) => [styles.tile, tileWidth ? { width: tileWidth } : styles.tileGuess, on && styles.tileOn, pressed && styles.pressed]}
            testID={`sheet-person-${p.id}`}
          >
            <View style={!on && styles.faded}>
              <Avatar name={p.avatarName} color={p.color} size={32} />
            </View>
            <AppText variant="caption" weight={on ? 'semibold' : 'medium'} color={colors.text} numberOfLines={1}>
              {p.label}
            </AppText>
            {on ? (
              <View style={styles.tick}>
                <Icon name="checkmark" size={12} color={colors.onPrimaryFill} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  const portions = (
    <View style={styles.section}>
      <View style={styles.hintRow}>
        <AppText variant="caption" color={hint.tone === 'warning' ? colors.warning : colors.textMuted} style={styles.flex}>
          {hint.text}
        </AppText>
        {pieces ? (
          <AppText variant="caption" weight="semibold" color={pieces.matches ? colors.primaryDark : colors.warning}>
            {`${pieces.given} of ${pieces.of}${pieces.matches ? ' ✓' : ''}`}
          </AppText>
        ) : null}
      </View>
      <View style={styles.portionCard}>
        {sharers.map((id, i) => {
          const p = peopleById[id];
          const name = p?.name ?? names[id] ?? 'Someone';
          return (
            <View key={id} style={[styles.portionRow, i > 0 && styles.portionDivider]}>
              <Avatar name={p?.avatarName ?? name} color={p?.color ?? colors.textFaint} size={32} />
              <View style={styles.flex}>
                <AppText numberOfLines={1}>{p?.label ?? name}</AppText>
                <AppText variant="label" weight="semibold" color={colors.text}>
                  {formatMoney(partOf(id), currency)}
                </AppText>
              </View>
              <Stepper value={shares[id]} min={0} max={99} onChange={(n) => setPortion(id, n)} accessibilityLabel={`Portions for ${name}`} />
            </View>
          );
        })}
      </View>
      {others.length > 0 ? (
        addingOthers ? (
          <View style={styles.chips}>
            {others.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                small
                onPress={() => setPortion(p.id, 1)}
                left={<Avatar name={p.avatarName} color={p.color} size={24} />}
                accessibilityLabel={`Add ${p.name} with one portion`}
              />
            ))}
          </View>
        ) : (
          <Pressable
            onPress={() => setAddingOthers(true)}
            accessibilityRole="button"
            accessibilityLabel="Add someone"
            style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
          >
            <FaceStack ids={others.map((p) => p.id)} people={peopleById} size={22} max={6} />
            <AppText variant="caption" style={styles.flex}>
              {others.length === 1 ? '1 other' : `${others.length} others`}
            </AppText>
            <AppText variant="caption" weight="semibold" color={colors.primaryDark}>
              + Add someone
            </AppText>
          </Pressable>
        )
      ) : null}
    </View>
  );

  return (
    <Sheet visible={visible} onClose={close} title={isNew ? 'New item' : 'Edit item'} footer={footer} scrollRef={scrollRef} testID="item-sheet">
      <View style={styles.body} key={round}>
        <TextField
          label="Item"
          value={fields.name}
          onChangeText={(name) => edit({ ...fields, name })}
          placeholder="e.g. Naan"
          autoCapitalize="words"
          autoFocus={isNew}
          maxLength={ITEM_NAME_MAX}
          returnKeyType="next"
          onFocus={() => reveal(0)}
          testID="sheet-item-name"
        />
        <View style={styles.numbers}>
          <View style={styles.qty}>
            <AppText variant="caption" weight="semibold" style={styles.qtyLabel}>
              Qty
            </AppText>
            <Stepper value={qty} min={1} max={999} onChange={(n) => edit({ ...fields, qty: String(n) })} accessibilityLabel="Quantity" />
          </View>
          <TextField
            label={qty > 1 ? `Price for all ${qty} (${symbol.trim()})` : `Price (${symbol.trim()})`}
            value={fields.amount}
            onChangeText={(amount) => edit({ ...fields, amount: limitDecimals(amount, decimals) })}
            placeholder="0.00"
            keyboardType="decimal-pad"
            returnKeyType="done"
            maxLength={14}
            selectTextOnFocus
            onFocus={() => reveal(0)}
            helper={unitCaption ? unitCaption.replace(/^\d+ × /, '') + ' each' : undefined}
            style={styles.flex}
            inputStyle={styles.right}
            testID="sheet-item-amount"
          />
          {!isNew ? (
            <Pressable
              onPress={remove}
              accessibilityRole="button"
              accessibilityLabel={confirmDelete ? `Tap again to delete ${title}` : `Delete ${title}`}
              style={({ pressed }) => [styles.delete, confirmDelete && styles.deleteConfirm, pressed && styles.pressed]}
              testID="sheet-delete"
            >
              {confirmDelete ? (
                <AppText variant="caption" weight="bold" color={colors.white}>
                  Delete?
                </AppText>
              ) : (
                <Icon name="trash-outline" size={20} color={colors.danger} />
              )}
            </Pressable>
          ) : null}
        </View>

        <View style={styles.whoHead}>
          <AppText variant="caption" weight="semibold" style={styles.cap}>
            WHO HAD IT?
          </AppText>
          {isNew && allTicked ? (
            <AppText variant="caption" color={colors.textMuted}>
              New items start with everyone
            </AppText>
          ) : null}
        </View>
        {sharers.length >= 2 || unequal ? (
          <SegmentedControl
            options={[
              { value: 'equal', label: 'Equally' },
              { value: 'unequal', label: 'Unequally' },
            ]}
            value={unequal ? 'unequal' : 'equal'}
            onChange={(v) => (v === 'equal' ? splitEqually() : setUnequal(true))}
          />
        ) : null}

        {unequal ? (
          portions
        ) : (
          <>
            {quickPicks}
            {crewForm}
            {people.length >= SEARCH_FROM ? (
              <View onLayout={(e) => (searchY.current = e.nativeEvent.layout.y)}>
                <TextField
                  value={search}
                  onChangeText={setSearch}
                  placeholder={`Search ${people.length} people`}
                  autoCorrect={false}
                  onFocus={() => reveal(searchY.current)}
                  testID="sheet-search"
                />
              </View>
            ) : null}
            {grid}
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = themed((colors) => StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  numbers: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  qty: { gap: spacing.xs },
  qtyLabel: { marginLeft: spacing.xxs },
  right: { textAlign: 'right' },
  delete: {
    marginTop: 22,
    minWidth: 48,
    height: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteConfirm: { backgroundColor: colors.danger, borderColor: colors.danger },
  whoHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.xs },
  cap: { letterSpacing: 0.6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chipIcon: { marginLeft: spacing.sm },
  changedChip: { borderStyle: 'dashed', borderColor: colors.accentLine, backgroundColor: colors.primarySoft },
  crewBox: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryBorder, backgroundColor: colors.background },
  crewHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  crewActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    height: 68,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  tileGuess: { width: '31%' },
  tileOn: { borderColor: colors.accentLine, backgroundColor: colors.primarySoft },
  faded: { opacity: 0.45 },
  tick: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primaryFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { gap: spacing.sm },
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  portionCard: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: spacing.md },
  portionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingVertical: spacing.xs },
  portionDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  footer: { gap: spacing.xs },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
}));
