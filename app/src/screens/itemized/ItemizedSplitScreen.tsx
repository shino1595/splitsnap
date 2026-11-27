import * as React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { ME_ID } from '../../types';
import type { BillCharge, BillItem, ID, ItemizedBill, ItemizedView } from '../../types';
import type { RootScreenProps } from '../../navigation/types';
import { useActions, useAppState } from '../../store/AppStore';
import { useDraft } from '../../store/draft';
import { listFriends, personName } from '../../store/selectors';
import { assignUnassignedToAll, setPortions, togglePerson } from '../../lib/itemized';
import { crewsOfGroup, freeCrewName } from '../../lib/crews';
import { newId } from '../../lib/ids';
import { formatMoney, minorToInputText } from '../../lib/money';
import { colors, spacing, themed } from '../../theme';
import {
  AppText,
  Banner,
  Button,
  Card,
  confirmAsync,
  Divider,
  Icon,
  OptionPicker,
  PersonAvatar,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '../../ui';
import {
  billFromSplit,
  buildSummary,
  displayNames,
  removeChargeFrom,
  removeItemFrom,
  sameBill,
  sharersOf,
  updateChargeIn,
  updateItemIn,
} from './itemizedEditor';
import { itemCountFor, itemRowView, nextPersonId, suggestByPerson, withoutPerson } from './pickerLogic';
import { AddChargeForm } from './components/AddChargeForm';
import { BillPeopleLine, BillPeopleSheet } from './components/BillPeople';
import { ByPersonView, PersonFooter } from './components/ByPersonView';
import { ChargeRow } from './components/ChargeRow';
import { ItemRow } from './components/ItemRow';
import { ItemSheet } from './components/ItemSheet';
import type { ItemSheetTarget } from './components/ItemSheet';
import type { PersonView } from './components/personView';
import { SummaryPanel } from './components/SummaryPanel';

type Props = RootScreenProps<'ItemizedSplit'>;

const VIEW_OPTIONS: { value: ItemizedView; label: string }[] = [
  { value: 'item', label: 'By item' },
  { value: 'person', label: 'By person' },
];

/** Shown instead of the item list while the bill has no items (manual entry). */
function EmptyBillIntro({ onAdd, onScan }: { onAdd: () => void; onScan: () => void }) {
  return (
    <Card style={styles.intro}>
      <View style={styles.introIcon}>
        <Icon name="receipt-outline" size={28} color={colors.primary} />
      </View>
      <AppText variant="heading" align="center">
        Add the items on the bill
      </AppText>
      <AppText color={colors.textMuted} align="center">
        Add each item and its price, then choose who had it. Tax, service and tips go in the section after the items.
      </AppText>
      <Button title="Add the first item" icon="add" onPress={onAdd} testID="add-first-item" />
      <Button title="Scan the bill instead" icon="camera-outline" variant="secondary" onPress={onScan} />
    </Card>
  );
}

export default function ItemizedSplitScreen({ navigation }: Props) {
  const state = useAppState();
  const actions = useActions();
  const { draft, setDraft } = useDraft();
  const currency = draft.currency;
  const participantIds = draft.participantIds;
  const group = draft.groupId ? state.groups[draft.groupId] : undefined;

  const [bill, setBill] = React.useState<ItemizedBill>(() => billFromSplit(draft.split));
  const initialBill = React.useRef(bill).current;
  const [addingPerson, setAddingPerson] = React.useState(false);
  const [peopleOpen, setPeopleOpen] = React.useState(false);
  const addAfterPeople = React.useRef(false);
  // People switched off on this bill (outside a group they would otherwise vanish from the list).
  const [removedHere, setRemovedHere] = React.useState<ID[]>([]);
  const [sheet, setSheet] = React.useState<ItemSheetTarget | null>(null);
  const sheetKey = React.useRef(0);
  const [view, setView] = React.useState<ItemizedView>(state.settings.itemizedView ?? 'item');
  const [personId, setPersonId] = React.useState<ID>(participantIds[0] ?? ME_ID);
  const [visited, setVisited] = React.useState<ID[]>([]);
  const finishingRef = React.useRef(false);

  // People on an item but no longer on the expense still show, so they can be taken off.
  const extraKey = React.useMemo(() => {
    const extra: ID[] = [];
    for (const item of bill.items) {
      for (const id of sharersOf(item)) if (participantIds.indexOf(id) < 0 && extra.indexOf(id) < 0) extra.push(id);
    }
    return extra.join('|');
  }, [bill.items, participantIds]);

  // Who could be on this bill: the group's members, or the expense's people and anyone switched off here.
  const candidateIds = React.useMemo(() => {
    const ids = group ? group.memberIds.slice() : participantIds.slice();
    for (const id of participantIds.concat(removedHere)) if (ids.indexOf(id) < 0) ids.push(id);
    return ids;
  }, [group, participantIds, removedHere]);

  const allPeople = React.useMemo<Record<ID, PersonView>>(() => {
    const ids = candidateIds.concat(extraKey ? extraKey.split('|').filter((id) => candidateIds.indexOf(id) < 0) : []);
    const raw = ids.map((id) => ({
      id,
      name: personName(state, id),
      avatarName: state.people[id]?.name ?? personName(state, id),
      color: state.people[id]?.color ?? colors.textFaint,
    }));
    const labels = displayNames(raw);
    const out: Record<ID, PersonView> = {};
    for (const p of raw) out[p.id] = { ...p, label: labels[p.id] };
    return out;
  }, [state, candidateIds, extraKey]);

  const people = React.useMemo<PersonView[]>(
    () => participantIds.concat(extraKey ? extraKey.split('|') : []).map((id) => allPeople[id]).filter((p): p is PersonView => !!p),
    [participantIds, extraKey, allPeople],
  );
  const participantViews = React.useMemo(() => people.filter((p) => participantIds.indexOf(p.id) >= 0), [people, participantIds]);
  const candidates = React.useMemo(() => candidateIds.map((id) => allPeople[id]).filter((p): p is PersonView => !!p), [candidateIds, allPeople]);
  const names = React.useMemo(() => {
    const out: Record<ID, string> = {};
    for (const id of Object.keys(allPeople)) out[id] = allPeople[id].label;
    return out;
  }, [allPeople]);

  const summary = React.useMemo(() => buildSummary(bill, participantIds, currency), [bill, participantIds, currency]);
  const dirty = React.useMemo(() => !sameBill(bill, initialBill), [bill, initialBill]);
  const crews = React.useMemo(() => crewsOfGroup(state.crews, group), [state.crews, group]);

  const friendsToAdd = React.useMemo(
    () => listFriends(state).filter((f) => participantIds.indexOf(f.id) < 0),
    [state, participantIds],
  );

  // ---------- Bill edits ----------

  const replaceItem = React.useCallback((next: BillItem) => setBill((b) => updateItemIn(b, next.id, () => next)), []);
  const deleteItem = React.useCallback((id: ID) => setBill((b) => removeItemFrom(b, id)), []);
  const addItem = React.useCallback((item: BillItem) => setBill((b) => ({ ...b, items: [...b.items, item] })), []);
  const replaceCharge = React.useCallback((next: BillCharge) => setBill((b) => updateChargeIn(b, next.id, () => next)), []);
  const deleteCharge = React.useCallback((id: ID) => setBill((b) => removeChargeFrom(b, id)), []);
  const addCharge = React.useCallback((charge: BillCharge) => setBill((b) => ({ ...b, charges: [...b.charges, charge] })), []);
  const assignUnassigned = React.useCallback(
    () => setBill((b) => assignUnassignedToAll(b, participantIds)),
    [participantIds],
  );

  const openItem = React.useCallback((itemId: ID, unequal: boolean = false) => {
    sheetKey.current += 1;
    setSheet({ kind: 'edit', itemId, unequal, key: sheetKey.current });
  }, []);
  const openNew = React.useCallback(() => {
    sheetKey.current += 1;
    setSheet({ kind: 'new', key: sheetKey.current });
  }, []);
  const closeSheet = React.useCallback(() => setSheet(null), []);

  const saveCrew = React.useMemo(() => {
    if (!group) return null;
    return (name: string, memberIds: ID[]): ID => {
      const id = newId('crew');
      actions.saveCrew(group.id, { id, name: freeCrewName(name, crews), memberIds });
      return id;
    };
  }, [group, crews, actions]);

  // ---------- Who is on the bill ----------

  const toggleOnBill = (id: ID, on: boolean) => {
    if (on) {
      if (participantIds.indexOf(id) >= 0) return;
      const ordered = candidateIds.filter((x) => x === id || participantIds.indexOf(x) >= 0);
      setDraft({ participantIds: ordered });
      setRemovedHere((r) => r.filter((x) => x !== id));
    } else {
      if (participantIds.indexOf(id) < 0 || participantIds.length <= 1) return;
      setDraft({ participantIds: participantIds.filter((x) => x !== id) });
      setBill((b) => withoutPerson(b, id));
      setRemovedHere((r) => (r.indexOf(id) >= 0 ? r : [...r, id]));
    }
  };

  // ---------- Views ----------

  const canSwitch = participantIds.length >= 2 && bill.items.length > 0;
  const shownView: ItemizedView = canSwitch ? view : 'item';
  const changeView = (v: ItemizedView) => {
    setView(v);
    actions.rememberSettings(v === 'person' ? { itemizedView: v, byPersonTipSeen: true } : { itemizedView: v });
  };
  const showTip = shownView === 'item' && suggestByPerson(bill.items.length, participantIds.length, !!state.settings.byPersonTipSeen);

  const currentId = participantIds.indexOf(personId) >= 0 ? personId : participantIds[0] ?? ME_ID;
  const nextId = nextPersonId(participantIds, currentId);
  const selectPerson = (id: ID) => {
    if (id !== currentId) setVisited((v) => (v.indexOf(currentId) >= 0 ? v : [...v, currentId]));
    setPersonId(id);
  };
  const toggleForPerson = React.useCallback(
    (itemId: ID) => setBill((b) => updateItemIn(b, itemId, (item) => togglePerson(item, currentId))),
    [currentId],
  );
  const portionsForPerson = React.useCallback(
    (itemId: ID, n: number) => setBill((b) => updateItemIn(b, itemId, (item) => setPortions(item, currentId, n))),
    [currentId],
  );

  // ---------- Leaving ----------

  usePreventRemove(dirty, ({ data }) => {
    if (finishingRef.current) {
      navigation.dispatch(data.action);
      return;
    }
    void confirmAsync('Discard your item split?', 'Your changes have not been added to the expense yet.', {
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    }).then((ok) => {
      if (ok) navigation.dispatch(data.action);
    });
  });

  const done = () => {
    if (!summary.canFinish) return;
    finishingRef.current = true;
    setDraft({ split: { method: 'itemized', bill }, amountText: minorToInputText(summary.total, currency) });
    const editorOpen = navigation.getState().routes.some((r) => r.name === 'AddExpense');
    if (editorOpen) navigation.popTo('AddExpense', { keepDraft: true });
    else navigation.navigate('AddExpense', { keepDraft: true });
  };

  // By person ends on the bill's totals when something still needs fixing; otherwise it finishes.
  const finishByPerson = () => {
    setVisited((v) => (v.indexOf(currentId) >= 0 ? v : [...v, currentId]));
    if (summary.canFinish) done();
    else setView('item');
  };

  const addPerson = () => {
    if (friendsToAdd.length > 0) setAddingPerson(true);
    else navigation.navigate('FriendEdit');
  };

  const onlyMe = participantIds.length < 2;
  const matchesPrinted = summary.printedTotal !== null && summary.printedDifference === 0;
  const currentSummary = summary.people.find((p) => p.personId === currentId);

  const footer =
    shownView === 'person' ? (
      <PersonFooter
        person={allPeople[currentId]}
        itemCount={itemCountFor(bill, currentId)}
        subtotal={currentSummary ? currentSummary.itemsSubtotal : 0}
        currency={currency}
        nextLabel={nextId ? allPeople[nextId]?.label ?? 'next person' : null}
        onNext={() => nextId && selectPerson(nextId)}
        onFinish={finishByPerson}
      />
    ) : (
      <SummaryPanel summary={summary} currency={currency} people={allPeople} onDone={done} onAssignUnassigned={assignUnassigned} />
    );

  return (
    <Screen keyboard footer={footer}>
      <View style={styles.content}>
        {canSwitch ? <SegmentedControl options={VIEW_OPTIONS} value={shownView} onChange={changeView} /> : null}

        {showTip ? (
          <View style={styles.tip} testID="by-person-tip">
            <View style={styles.tipText}>
              <Icon name="sparkles-outline" size={16} color={colors.primaryDark} />
              <AppText variant="caption" color={colors.text} style={styles.flex}>
                <AppText variant="caption" weight="bold" color={colors.text}>
                  {`Long bill: ${bill.items.length} items and ${participantIds.length} people. `}
                </AppText>
                Try By person: pick someone, tick what they had, then the next person.
              </AppText>
            </View>
            <View style={styles.tipActions}>
              <Button title="Try By person" size="sm" onPress={() => changeView('person')} testID="by-person-tip-try" />
              <Button title="Not now" size="sm" variant="ghost" onPress={() => actions.rememberSettings({ byPersonTipSeen: true })} />
            </View>
          </View>
        ) : null}

        {onlyMe ? (
          <Banner
            tone="warning"
            title="Only you are on this expense"
            message={
              draft.groupId
                ? 'Add members to this group to split items with them.'
                : 'Add the friends you ate with, then choose who had each item.'
            }
            actionTitle={draft.groupId ? undefined : 'Add a person'}
            onAction={draft.groupId ? undefined : addPerson}
          />
        ) : null}

        {shownView === 'person' ? (
          <ByPersonView
            bill={bill}
            currency={currency}
            participants={participantViews}
            participantIds={participantIds}
            names={names}
            itemAmounts={summary.itemAmounts}
            currentId={currentId}
            visited={visited}
            onSelect={selectPerson}
            onToggle={toggleForPerson}
            onPortions={portionsForPerson}
            onOpenItem={openItem}
            onAddItem={openNew}
          />
        ) : (
          <>
            <BillPeopleLine participants={participantViews} peopleById={allPeople} onPress={() => setPeopleOpen(true)} />

            <SectionHeader
              title={
                bill.merchant
                  ? `${bill.merchant} · ${bill.items.length} ${bill.items.length === 1 ? 'item' : 'items'}`
                  : `Items · ${bill.items.length}`
              }
              right={
                <AppText variant="caption" weight="semibold">
                  {formatMoney(summary.itemsSubtotal, currency)}
                </AppText>
              }
            />
            {bill.items.length === 0 ? <EmptyBillIntro onAdd={openNew} onScan={() => navigation.replace('ScanBill')} /> : null}
            {bill.items.length > 0 ? (
              <Card padded={false} style={styles.list}>
                {bill.items.map((item, i) => (
                  <View key={item.id}>
                    {i > 0 ? <Divider /> : null}
                    <ItemRow
                      item={item}
                      currency={currency}
                      view={itemRowView(item, participantIds, names, currency, summary.itemAmounts[item.id])}
                      people={allPeople}
                      onPress={openItem}
                    />
                  </View>
                ))}
                <Divider />
                <Pressable
                  onPress={openNew}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
                  testID="add-item"
                >
                  <Icon name="add-circle-outline" size={20} color={colors.primaryDark} />
                  <AppText weight="semibold" color={colors.primaryDark}>
                    Add item
                  </AppText>
                </Pressable>
              </Card>
            ) : null}

            <SectionHeader
              title="Tax & charges"
              right={
                bill.charges.length > 0 ? (
                  <AppText variant="caption" weight="semibold">
                    {formatMoney(summary.chargesTotal, currency, { signed: summary.chargesTotal < 0 })}
                  </AppText>
                ) : undefined
              }
            />
            <Card style={styles.charges}>
              {bill.charges.length === 0 ? (
                <AppText variant="caption" style={styles.noCharges}>
                  No tax or charges yet. Add GST, service charge, a tip or a discount if the bill has one.
                </AppText>
              ) : (
                bill.charges.map((charge, i) => (
                  <View key={charge.id}>
                    {i > 0 ? <Divider /> : null}
                    <ChargeRow
                      charge={charge}
                      currency={currency}
                      itemsSubtotal={summary.itemsSubtotal}
                      checkPercent={!matchesPrinted}
                      onChange={replaceCharge}
                      onDelete={deleteCharge}
                    />
                  </View>
                ))
              )}
              <AddChargeForm currency={currency} itemsSubtotal={summary.itemsSubtotal} onAdd={addCharge} />
            </Card>
            <AppText variant="caption" style={styles.note}>
              Charges are shared in proportion to what each person had, just like tax on the real bill. Choose
              “Equally” to split one evenly between everyone who had items.
            </AppText>
          </>
        )}
      </View>

      <ItemSheet
        target={sheet}
        bill={bill}
        currency={currency}
        people={people}
        peopleById={allPeople}
        participantIds={participantIds}
        names={names}
        crews={crews}
        onSaveCrew={saveCrew}
        onChange={replaceItem}
        onAdd={addItem}
        onDelete={deleteItem}
        onClose={closeSheet}
      />

      <BillPeopleSheet
        visible={peopleOpen}
        onClose={() => setPeopleOpen(false)}
        onClosed={() => {
          if (!addAfterPeople.current) return;
          addAfterPeople.current = false;
          addPerson();
        }}
        candidates={candidates}
        onBill={participantIds}
        onToggle={toggleOnBill}
        onAddPerson={
          draft.groupId
            ? undefined
            : () => {
                addAfterPeople.current = true;
                setPeopleOpen(false);
              }
        }
      />

      <OptionPicker<ID>
        visible={addingPerson}
        onClose={() => setAddingPerson(false)}
        title="Add a person"
        searchable={friendsToAdd.length > 8}
        options={friendsToAdd.map((f) => ({ value: f.id, label: f.name, left: <PersonAvatar person={f} size={36} /> }))}
        onSelect={(id) => setDraft({ participantIds: [...participantIds, id] })}
      />
    </Screen>
  );
}

const styles = themed((colors) => StyleSheet.create({
  content: { gap: spacing.md },
  intro: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl },
  introIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { overflow: 'hidden' },
  flex: { flex: 1, minWidth: 0 },
  tip: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  tipText: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  tipActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md },
  pressed: { opacity: 0.6 },
  charges: { paddingTop: spacing.xs, gap: spacing.sm },
  noCharges: { paddingVertical: spacing.sm },
  note: { paddingHorizontal: spacing.xs },
}));
