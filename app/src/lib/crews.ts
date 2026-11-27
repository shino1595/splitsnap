// Crews: named sets of a group's members ("Veg crew") used as quick picks on the item split
// screen. Pure helpers; the crews themselves live in AppState.crews, on this phone only.
import type { Crew, Group, ID } from '../types';

export const CREW_NAME_MAX = 30;
/** Most crews a group keeps. */
export const CREWS_MAX = 20;
/** Names offered when saving a crew. */
export const CREW_NAME_SUGGESTIONS = ['Veg', 'Non-veg', 'Drinks', 'Kids'];

/** The crew with a tidy name and only current group members (each once). null when nothing usable is left. */
export function cleanCrew(crew: Crew, groupMemberIds: ID[]): Crew | null {
  if (!crew || typeof crew.id !== 'string' || !crew.id) return null;
  const name = typeof crew.name === 'string' ? crew.name.trim().replace(/\s+/g, ' ').slice(0, CREW_NAME_MAX).trim() : '';
  if (!name) return null;
  const memberIds: ID[] = [];
  for (const id of Array.isArray(crew.memberIds) ? crew.memberIds : []) {
    if (typeof id === 'string' && groupMemberIds.indexOf(id) >= 0 && memberIds.indexOf(id) < 0) memberIds.push(id);
  }
  if (memberIds.length === 0) return null;
  return { id: crew.id, name, memberIds };
}

/** Saved crews from storage, cleaned against the groups that still exist. Never throws; drops what it can't use. */
export function validCrews(value: unknown, groups: Record<ID, Group>): Record<ID, Crew[]> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const out: Record<ID, Crew[]> = {};
  for (const groupId of Object.keys(value)) {
    const group = groups[groupId];
    const list: unknown = (value as Record<string, unknown>)[groupId];
    if (!group || !Array.isArray(list)) continue;
    const crews: Crew[] = [];
    for (const raw of list) {
      if (typeof raw !== 'object' || raw === null) continue;
      const crew = cleanCrew(raw as Crew, group.memberIds);
      if (crew && !crews.some((c) => c.id === crew.id) && crews.length < CREWS_MAX) crews.push(crew);
    }
    if (crews.length > 0) out[groupId] = crews;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** A group's crews with members who left the group dropped (and crews left empty hidden). */
export function crewsOfGroup(all: Record<ID, Crew[]> | undefined, group: Group | undefined): Crew[] {
  if (!all || !group) return [];
  const out: Crew[] = [];
  for (const crew of all[group.id] ?? []) {
    const clean = cleanCrew(crew, group.memberIds);
    if (clean) out.push(clean);
  }
  return out;
}

/** Crew members who are on this bill, in the bill's order. */
export function crewOnBill(crew: Crew, participantIds: ID[]): ID[] {
  return participantIds.filter((id) => crew.memberIds.indexOf(id) >= 0);
}

export interface CrewChip {
  /** The ticked people are exactly the crew (as far as it is on this bill). */
  selected: boolean;
  /** The crew was picked for this item, then people were ticked or unticked. */
  changed: boolean;
  /** 'Veg crew', 'Veg crew − Gita', 'Veg crew + Ben', 'Veg crew, changed'. */
  label: string;
}

/**
 * How a crew's chip looks for the people ticked on an item. `picked` says whether this crew was
 * the last one tapped for the item: only then do changes show on it ("Veg crew − Gita").
 */
export function crewChip(crew: Crew, sharers: ID[], participantIds: ID[], names: Record<ID, string>, picked: boolean): CrewChip {
  const members = crewOnBill(crew, participantIds);
  const missing = members.filter((id) => sharers.indexOf(id) < 0);
  const extra = sharers.filter((id) => members.indexOf(id) < 0);
  const exact = members.length > 0 && missing.length === 0 && extra.length === 0;
  if (exact) return { selected: true, changed: false, label: crew.name };
  if (!picked) return { selected: false, changed: false, label: crew.name };
  const nameOf = (id: ID) => names[id] ?? 'someone';
  const parts: string[] = [];
  if (missing.length + extra.length > 2) return { selected: false, changed: true, label: `${crew.name}, changed` };
  for (const id of missing) parts.push(`− ${nameOf(id)}`);
  for (const id of extra) parts.push(`+ ${nameOf(id)}`);
  return { selected: false, changed: true, label: `${crew.name} ${parts.join(' ')}` };
}

/** A crew name that isn't taken yet in this group: 'Veg', then 'Veg 2', 'Veg 3'… */
export function freeCrewName(name: string, crews: Crew[], exceptId?: ID): string {
  const base = name.trim().replace(/\s+/g, ' ').slice(0, CREW_NAME_MAX).trim();
  const taken = (n: string) => crews.some((c) => c.id !== exceptId && c.name.toLowerCase() === n.toLowerCase());
  if (!taken(base)) return base;
  for (let i = 2; i < 100; i++) {
    const next = `${base.slice(0, CREW_NAME_MAX - String(i).length - 1)} ${i}`;
    if (!taken(next)) return next;
  }
  return base;
}
