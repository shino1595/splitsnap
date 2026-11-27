// Pure logic behind the two ways of assigning items: By item (one line per item and an item
// sheet) and By person (pick someone, tick what they had). Everything edits the same bill.
import type { BillItem, CurrencyCode, ID, ItemizedBill, Minor } from '../../types';
import { ME_ID } from '../../types';
import { formatMoney } from '../../lib/money';
import { hasUnequalPortions, itemShares, sharersOf, totalPortions } from './itemizedEditor';

/** A bill with at least this many items and people gets the one-time "try By person" tip. */
export const BY_PERSON_TIP_ITEMS = 8;
export const BY_PERSON_TIP_PEOPLE = 4;

export function suggestByPerson(itemCount: number, peopleCount: number, tipSeen: boolean): boolean {
  return !tipSeen && itemCount >= BY_PERSON_TIP_ITEMS && peopleCount >= BY_PERSON_TIP_PEOPLE;
}

/** 'Asha', 'Asha and you', 'Asha, Chloe and you'. 'You' stays capitalised only at the start. */
export function joinNames(ids: ID[], names: Record<ID, string>): string {
  const labels = ids.map((id, i) => {
    const name = names[id] ?? 'Someone';
    return i > 0 && id === ME_ID && name === 'You' ? 'you' : name;
  });
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function everyoneOnBill(ids: ID[], participantIds: ID[]): boolean {
  return participantIds.length > 1 && ids.length === participantIds.length && participantIds.every((id) => ids.indexOf(id) >= 0);
}

// ---------- By item ----------

export type RowBadge = { kind: 'everyone' } | { kind: 'people'; ids: ID[] } | { kind: 'choose' };

export interface ItemRowView {
  badge: RowBadge;
  caption: string;
  /** 'warning' = nobody has it yet; 'uneven' = people have different portions. */
  tone: 'muted' | 'warning' | 'uneven';
}

/** The one-line row of an item: who had it (faces or "Everyone") and the line under its name. */
export function itemRowView(
  item: BillItem,
  participantIds: ID[],
  names: Record<ID, string>,
  currency: CurrencyCode,
  amounts?: Record<ID, Minor>,
): ItemRowView {
  const ids = sharersOf(item);
  if (ids.length === 0) return { badge: { kind: 'choose' }, caption: 'Not assigned', tone: 'warning' };
  const badge: RowBadge = everyoneOnBill(ids, participantIds) ? { kind: 'everyone' } : { kind: 'people', ids };
  if (hasUnequalPortions(item)) {
    const parts = ids.map((id) => `${names[id] ?? 'Someone'} ${item.shares[id]}`);
    return { badge, caption: `Uneven · ${parts.join(', ')}`, tone: 'uneven' };
  }
  if (ids.length === 1) return { badge, caption: `Only ${names[ids[0]] ?? 'someone'}`, tone: 'muted' };
  const parts = itemShares(item, amounts).map((s) => s.amount);
  const min = Math.min(...parts);
  const exact = parts.every((a) => a === min);
  return { badge, caption: `${ids.length} people · ${exact ? '' : '≈ '}${formatMoney(min, currency)} each`, tone: 'muted' };
}

/** The people on the item above (to tick the same ones), or null for the first item or one above with nobody. */
export function sharersAbove(bill: ItemizedBill, itemId: ID | null): ID[] | null {
  const index = itemId === null ? bill.items.length : bill.items.findIndex((i) => i.id === itemId);
  if (index <= 0) return null;
  const ids = sharersOf(bill.items[index - 1]);
  return ids.length > 0 ? ids : null;
}

/** Shares where each of `ids` has one portion. */
export function equalShares(ids: ID[]): Record<ID, number> {
  const shares: Record<ID, number> = {};
  for (const id of ids) shares[id] = 1;
  return shares;
}

/** The bill with this person taken off every item (they weren't at the meal). */
export function withoutPerson(bill: ItemizedBill, personId: ID): ItemizedBill {
  if (!bill.items.some((item) => (item.shares ?? {})[personId] !== undefined)) return bill;
  return {
    ...bill,
    items: bill.items.map((item) => {
      if ((item.shares ?? {})[personId] === undefined) return item;
      const shares = { ...item.shares };
      delete shares[personId];
      return { ...item, shares };
    }),
  };
}

/**
 * Pieces handed out against the quantity, for items with a count above 1. null when more people
 * share it than there are pieces (2 lassis between 4): then the numbers are portions, not pieces,
 * as in portionsHint.
 */
export function piecesGiven(item: BillItem): { given: number; of: number; matches: boolean } | null {
  if (!isCountable(item) || sharersOf(item).length > item.quantity) return null;
  const given = totalPortions(item);
  return { given, of: item.quantity, matches: given === item.quantity };
}

// ---------- By person ----------

/** Items bought as several pieces (4 naan): By person sets how many each person had. */
export function isCountable(item: BillItem): boolean {
  return Number.isInteger(item.quantity) && item.quantity > 1;
}

export interface PersonRowView {
  has: boolean;
  portions: number;
  countable: boolean;
  /** 'Everyone', 'with Dev and Hugo', 'Asha, Ella and Gita', 'Only Ben', 'No one yet'. */
  who: string;
  /** '4 of 4 given ✓', '3 of 4 given'; null for single items. */
  given: string | null;
  /** '2 portions' when this person has more than one portion of a single item. */
  portionsNote: string | null;
  tone: 'muted' | 'warning';
}

/** One item's line while assigning for `personId`. */
export function personRowView(item: BillItem, personId: ID, participantIds: ID[], names: Record<ID, string>): PersonRowView {
  const ids = sharersOf(item);
  const has = ids.indexOf(personId) >= 0;
  const portions = has ? item.shares[personId] : 0;
  const countable = isCountable(item);
  const others = ids.filter((id) => id !== personId);
  let who: string;
  if (ids.length === 0) who = 'No one yet';
  else if (everyoneOnBill(ids, participantIds)) who = 'Everyone';
  else if (has) who = others.length > 0 ? `with ${joinNames(others, names)}` : `Only ${names[personId] ?? 'them'}`;
  else who = joinNames(others, names);
  const pieces = piecesGiven(item);
  const given = pieces ? `${pieces.given} of ${pieces.of} given${pieces.matches ? ' ✓' : ''}` : null;
  const portionsNote = has && !countable && portions > 1 ? `${portions} portions` : null;
  return { has, portions, countable, who, given, portionsNote, tone: ids.length === 0 ? 'warning' : 'muted' };
}

/** How many items this person has a part of. */
export function itemCountFor(bill: ItemizedBill, personId: ID): number {
  return bill.items.filter((item) => sharersOf(item).indexOf(personId) >= 0).length;
}

/** The person after `current` in the bill's order, or null when `current` is the last one. */
export function nextPersonId(order: ID[], current: ID): ID | null {
  const at = order.indexOf(current);
  if (at < 0) return order[0] ?? null;
  return at + 1 < order.length ? order[at + 1] : null;
}
