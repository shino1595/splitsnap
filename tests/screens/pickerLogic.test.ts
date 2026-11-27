import { ME_ID } from '../../app/src/types';
import type { BillItem, ItemizedBill } from '../../app/src/types';
import {
  equalShares,
  itemCountFor,
  itemRowView,
  joinNames,
  nextPersonId,
  personRowView,
  piecesGiven,
  sharersAbove,
  suggestByPerson,
  withoutPerson,
} from '../../app/src/screens/itemized/pickerLogic';

const A = 'p_a';
const B = 'p_b';
const C = 'p_c';
const PEOPLE = [ME_ID, A, B, C];
const NAMES = { [ME_ID]: 'You', [A]: 'Asha', [B]: 'Ben', [C]: 'Chloe' };

function item(id: string, amount: number, shares: Record<string, number>, quantity = 1): BillItem {
  return { id, name: id, quantity, amount, shares };
}

const naan = item('naan', 24000, { [ME_ID]: 2, [A]: 1, [B]: 1 }, 4);
const paneer = item('paneer', 38000, { [ME_ID]: 1, [A]: 1, [C]: 1 });
const dal = item('dal', 29000, equalShares(PEOPLE));
const noodles = item('noodles', 26000, {});
const bill: ItemizedBill = { items: [naan, paneer, dal, noodles], charges: [] };

describe('joinNames', () => {
  it('joins with commas and "and", and writes you in lower case after the first name', () => {
    expect(joinNames([A], NAMES)).toBe('Asha');
    expect(joinNames([A, ME_ID], NAMES)).toBe('Asha and you');
    expect(joinNames([ME_ID, A, C], NAMES)).toBe('You, Asha and Chloe');
  });
});

describe('By item rows', () => {
  it('shows Everyone, faces, Choose and uneven portions', () => {
    expect(itemRowView(dal, PEOPLE, NAMES, 'INR')).toEqual({ badge: { kind: 'everyone' }, caption: '4 people · ₹72.50 each', tone: 'muted' });
    expect(itemRowView(paneer, PEOPLE, NAMES, 'INR').badge).toEqual({ kind: 'people', ids: [ME_ID, A, C] });
    expect(itemRowView(noodles, PEOPLE, NAMES, 'INR')).toEqual({ badge: { kind: 'choose' }, caption: 'Not assigned', tone: 'warning' });
    expect(itemRowView(naan, PEOPLE, NAMES, 'INR')).toMatchObject({ caption: 'Uneven · You 2, Asha 1, Ben 1', tone: 'uneven' });
  });

  it('marks a split that does not divide exactly, and names a single person', () => {
    expect(itemRowView(paneer, PEOPLE, NAMES, 'INR').caption).toBe('3 people · ≈ ₹126.66 each');
    expect(itemRowView(item('x', 500, { [B]: 1 }), PEOPLE, NAMES, 'INR').caption).toBe('Only Ben');
  });

  it('finds the people on the item above', () => {
    expect(sharersAbove(bill, 'paneer')).toEqual([ME_ID, A, B]);
    expect(sharersAbove(bill, 'naan')).toBeNull();
    // A new item goes at the end, so "above" is the last item; that one has nobody yet.
    expect(sharersAbove(bill, null)).toBeNull();
    expect(sharersAbove({ items: [naan], charges: [] }, null)).toEqual([ME_ID, A, B]);
  });

  it('takes someone off every item of the bill', () => {
    const out = withoutPerson(bill, A);
    expect(out.items.map((i) => Object.keys(i.shares))).toEqual([[ME_ID, B], [ME_ID, C], [ME_ID, B, C], []]);
    expect(withoutPerson(bill, 'p_nobody')).toBe(bill);
  });
});

describe('By person rows', () => {
  it('counts pieces for items with a quantity', () => {
    expect(piecesGiven(naan)).toEqual({ given: 4, of: 4, matches: true });
    expect(piecesGiven(paneer)).toBeNull();
    const row = personRowView(naan, B, PEOPLE, NAMES);
    expect(row).toMatchObject({ has: true, portions: 1, countable: true, who: 'with You and Asha', given: '4 of 4 given ✓' });
    expect(personRowView({ ...naan, shares: { [ME_ID]: 2 } }, B, PEOPLE, NAMES).given).toBe('2 of 4 given');
  });

  it('does not count pieces when more people share an item than there are pieces', () => {
    const lassi = item('lassi', 18000, equalShares(PEOPLE), 2);
    expect(piecesGiven(lassi)).toBeNull();
    expect(personRowView(lassi, B, PEOPLE, NAMES)).toMatchObject({ countable: true, given: null, who: 'Everyone' });
  });

  it('describes who else had an item', () => {
    expect(personRowView(dal, B, PEOPLE, NAMES).who).toBe('Everyone');
    expect(personRowView(paneer, B, PEOPLE, NAMES)).toMatchObject({ has: false, who: 'You, Asha and Chloe' });
    expect(personRowView(item('x', 500, { [B]: 1 }), B, PEOPLE, NAMES).who).toBe('Only Ben');
    expect(personRowView(noodles, B, PEOPLE, NAMES)).toMatchObject({ who: 'No one yet', tone: 'warning' });
  });

  it('notes a double portion of a single dish', () => {
    const biryani = item('biryani', 42000, { [B]: 2, [C]: 1 });
    expect(personRowView(biryani, B, PEOPLE, NAMES).portionsNote).toBe('2 portions');
    expect(personRowView(biryani, C, PEOPLE, NAMES).portionsNote).toBeNull();
  });

  it('counts items per person and walks to the next person', () => {
    expect(itemCountFor(bill, ME_ID)).toBe(3);
    expect(itemCountFor(bill, C)).toBe(2);
    expect(nextPersonId(PEOPLE, A)).toBe(B);
    expect(nextPersonId(PEOPLE, C)).toBeNull();
    expect(nextPersonId(PEOPLE, 'p_gone')).toBe(ME_ID);
  });
});

describe('the By person tip', () => {
  it('shows once on long bills with enough people', () => {
    expect(suggestByPerson(8, 4, false)).toBe(true);
    expect(suggestByPerson(7, 9, false)).toBe(false);
    expect(suggestByPerson(12, 3, false)).toBe(false);
    expect(suggestByPerson(12, 9, true)).toBe(false);
  });
});
