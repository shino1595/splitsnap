import { ME_ID } from '../../app/src/types';
import type { Crew, Group } from '../../app/src/types';
import { CREW_NAME_MAX, cleanCrew, crewChip, crewOnBill, crewsOfGroup, freeCrewName, validCrews } from '../../app/src/lib/crews';
import { readSavedState } from '../../app/src/store/stateShape';
import { A, B, C, TRIP, makeState, run, stamp } from '../store/fixtures';

const MEMBERS = [ME_ID, A, B, C];
const NAMES = { [ME_ID]: 'You', [A]: 'Aarav', [B]: 'Bhavna', [C]: 'Chirag' };
const veg: Crew = { id: 'crew_veg', name: 'Veg crew', memberIds: [ME_ID, A, B] };

function group(memberIds: string[] = MEMBERS): Group {
  return { id: TRIP, name: 'Trip', type: 'trip', emoji: '✈️', memberIds, simplifyDebts: true, defaultCurrency: 'INR', createdAt: '2026-10-01T10:00:00.000Z' };
}

describe('cleanCrew', () => {
  it('tidies the name and keeps only group members, once each', () => {
    const crew = cleanCrew({ id: 'c1', name: '  Veg   crew ', memberIds: [A, 'p_gone', A, ME_ID] }, MEMBERS);
    expect(crew).toEqual({ id: 'c1', name: 'Veg crew', memberIds: [A, ME_ID] });
  });

  it('cuts long names and refuses a crew with no name or no members left', () => {
    expect(cleanCrew({ id: 'c1', name: 'x'.repeat(50), memberIds: [A] }, MEMBERS)?.name.length).toBe(CREW_NAME_MAX);
    expect(cleanCrew({ id: 'c1', name: '   ', memberIds: [A] }, MEMBERS)).toBeNull();
    expect(cleanCrew({ id: 'c1', name: 'Drinks', memberIds: ['p_gone'] }, MEMBERS)).toBeNull();
    expect(cleanCrew({ id: '', name: 'Drinks', memberIds: [A] }, MEMBERS)).toBeNull();
  });
});

describe('validCrews and crewsOfGroup', () => {
  it('drops crews of groups that no longer exist and anything malformed', () => {
    const groups = { [TRIP]: group() };
    const saved = {
      [TRIP]: [veg, { id: 'bad' }, 'nonsense', veg],
      g_gone: [veg],
    };
    expect(validCrews(saved, groups)).toEqual({ [TRIP]: [veg] });
    expect(validCrews('nonsense', groups)).toBeUndefined();
    expect(validCrews({ [TRIP]: [] }, groups)).toBeUndefined();
  });

  it('hides members who left the group', () => {
    expect(crewsOfGroup({ [TRIP]: [veg] }, group([ME_ID, A]))).toEqual([{ ...veg, memberIds: [ME_ID, A] }]);
    expect(crewsOfGroup(undefined, group())).toEqual([]);
  });
});

describe('crew chips', () => {
  it('lists crew members in the bill order, skipping people not on the bill', () => {
    expect(crewOnBill(veg, [B, ME_ID, C])).toEqual([B, ME_ID]);
  });

  it('is selected when the ticked people are exactly the crew on this bill', () => {
    expect(crewChip(veg, [ME_ID, A, B], MEMBERS, NAMES, false)).toEqual({ selected: true, changed: false, label: 'Veg crew' });
    // Bhavna isn't on this bill, so the crew is You and Aarav here.
    expect(crewChip(veg, [ME_ID, A], [ME_ID, A, C], NAMES, false).selected).toBe(true);
  });

  it('shows what changed only on the crew that was picked for the item', () => {
    expect(crewChip(veg, [ME_ID, A], MEMBERS, NAMES, true)).toEqual({ selected: false, changed: true, label: 'Veg crew − Bhavna' });
    expect(crewChip(veg, [ME_ID, A, B, C], MEMBERS, NAMES, true).label).toBe('Veg crew + Chirag');
    expect(crewChip(veg, [ME_ID, C], MEMBERS, NAMES, true).label).toBe('Veg crew, changed');
    expect(crewChip(veg, [ME_ID, A], MEMBERS, NAMES, false)).toEqual({ selected: false, changed: false, label: 'Veg crew' });
  });
});

describe('freeCrewName', () => {
  it('numbers a name that is already taken in the group', () => {
    const crews = [veg, { id: 'c2', name: 'Veg crew 2', memberIds: [A] }];
    expect(freeCrewName('veg crew', crews)).toBe('veg crew 3');
    expect(freeCrewName('Drinks', crews)).toBe('Drinks');
    expect(freeCrewName('Veg crew', crews, 'crew_veg')).toBe('Veg crew');
  });
});

describe('crews in the store', () => {
  it('saves, replaces and deletes a crew without an activity entry', () => {
    const start = makeState();
    let state = run(start, { type: 'crew/save', groupId: TRIP, crew: veg });
    expect(state.crews).toEqual({ [TRIP]: [veg] });
    expect(state.activity).toBe(start.activity);
    state = run(state, { type: 'crew/save', groupId: TRIP, crew: { ...veg, name: 'Veggies', memberIds: [A, 'p_gone'] } });
    expect(state.crews?.[TRIP]).toEqual([{ id: 'crew_veg', name: 'Veggies', memberIds: [A] }]);
    state = run(state, { type: 'crew/delete', groupId: TRIP, crewId: 'crew_veg' });
    expect(state.crews).toBeUndefined();
  });

  it('ignores crews for unknown groups and crews with nobody left', () => {
    const start = makeState();
    expect(run(start, { type: 'crew/save', groupId: 'g_none', crew: veg })).toBe(start);
    expect(run(start, { type: 'crew/save', groupId: TRIP, crew: { ...veg, memberIds: ['p_gone'] } })).toBe(start);
  });

  it('drops a group’s crews when the group is deleted', () => {
    let state = run(makeState(), { type: 'crew/save', groupId: TRIP, crew: veg });
    state = run(state, { type: 'group/delete', id: TRIP, ...stamp() });
    expect(state.groups[TRIP]).toBeUndefined();
    expect(state.crews).toBeUndefined();
  });

  it('survives a save and load, and a damaged crews entry never fails the load', () => {
    const state = run(makeState(), { type: 'crew/save', groupId: TRIP, crew: veg });
    const loaded = readSavedState(JSON.stringify(state));
    expect(loaded.kind === 'ok' && loaded.state.crews).toEqual({ [TRIP]: [veg] });
    const damaged = readSavedState(JSON.stringify({ ...state, crews: { [TRIP]: 'oops' } }));
    expect(damaged.kind).toBe('ok');
    expect(damaged.kind === 'ok' && damaged.state.crews).toBeUndefined();
  });
});

describe('remembered item split view', () => {
  it('remembers the view and the tip without an activity entry', () => {
    const start = makeState();
    const state = run(start, { type: 'settings/remember', patch: { itemizedView: 'person', byPersonTipSeen: true } });
    expect(state.settings.itemizedView).toBe('person');
    expect(state.settings.byPersonTipSeen).toBe(true);
    expect(state.activity).toBe(start.activity);
    expect(run(state, { type: 'settings/remember', patch: { itemizedView: 'person' } })).toBe(state);
  });

  it('drops an unknown view when loading', () => {
    const state = makeState();
    const raw = JSON.stringify({ ...state, settings: { ...state.settings, itemizedView: 'grid', byPersonTipSeen: 'yes' } });
    const loaded = readSavedState(raw);
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') {
      expect(loaded.state.settings.itemizedView).toBeUndefined();
      expect(loaded.state.settings.byPersonTipSeen).toBeUndefined();
    }
  });
});
