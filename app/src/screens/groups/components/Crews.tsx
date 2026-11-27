import * as React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Crew, Group, ID } from '../../../types';
import { useActions, useAppState } from '../../../store/AppStore';
import { personName } from '../../../store/selectors';
import { CREW_NAME_MAX, CREW_NAME_SUGGESTIONS, crewsOfGroup, freeCrewName } from '../../../lib/crews';
import { newId } from '../../../lib/ids';
import { colors, radius, spacing, themed } from '../../../theme';
import { AppText, Avatar, Button, Chip, Divider, Icon, SectionHeader, Sheet, TextField } from '../../../ui';
import { ListCard } from './ListCard';

interface Member {
  id: ID;
  name: string;
  color: string;
}

function useMembers(group: Group): Member[] {
  const state = useAppState();
  return React.useMemo(
    () =>
      group.memberIds.map((id) => ({
        id,
        name: personName(state, id),
        color: state.people[id]?.color ?? colors.textFaint,
      })),
    [group.memberIds, state],
  );
}

/** Small overlapping faces of a crew. */
function Faces({ ids, members }: { ids: ID[]; members: Member[] }) {
  const shown = ids.slice(0, 4);
  return (
    <View style={styles.faces}>
      {shown.map((id, i) => {
        const m = members.find((x) => x.id === id);
        return (
          <View key={id} style={[styles.faceRing, i > 0 && styles.faceOverlap]}>
            <Avatar name={m?.name ?? '?'} color={m?.color ?? colors.textFaint} size={24} />
          </View>
        );
      })}
      {ids.length > shown.length ? (
        <AppText variant="caption" weight="semibold" style={styles.more}>
          {`+${ids.length - shown.length}`}
        </AppText>
      ) : null}
    </View>
  );
}

/** Edit group → Crews: named sets of members ("Veg crew") offered as quick picks on item splits. */
export function CrewsSection({ group }: { group: Group }) {
  const state = useAppState();
  const actions = useActions();
  const members = useMembers(group);
  const crews = React.useMemo(() => crewsOfGroup(state.crews, group), [state.crews, group]);
  const [editing, setEditing] = React.useState<{ crew: Crew | null; key: number } | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const keyRef = React.useRef(0);
  const open = (crew: Crew | null) => {
    keyRef.current += 1;
    setEditing({ crew, key: keyRef.current });
    setSheetOpen(true);
  };
  const namesOf = (ids: ID[]) => ids.map((id) => members.find((m) => m.id === id)?.name ?? 'Someone').join(', ');

  if (group.memberIds.length < 2) return null;

  return (
    <>
      <SectionHeader
        title={`Crews · ${crews.length}`}
        right={
          <Pressable onPress={() => open(null)} accessibilityRole="button" hitSlop={8} testID="crew-new">
            <AppText variant="caption" weight="semibold" color={colors.primaryDark}>
              + New crew
            </AppText>
          </Pressable>
        }
      />
      <ListCard>
        {crews.length === 0 ? (
          <Pressable onPress={() => open(null)} accessibilityRole="button" style={({ pressed }) => [styles.empty, pressed && styles.pressed]}>
            <Icon name="star-outline" size={20} color={colors.primary} />
            <AppText variant="caption" style={styles.flex}>
              No crews yet. Make one for people who often share, like “Veg” or “Drinks”, and pick them in one tap when you split a
              bill by item.
            </AppText>
          </Pressable>
        ) : (
          crews.map((crew, i) => (
            <View key={crew.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                onPress={() => open(crew)}
                accessibilityRole="button"
                accessibilityLabel={`Crew ${crew.name}: ${namesOf(crew.memberIds)}. Tap to change`}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                testID={`crew-${crew.id}`}
              >
                <View style={styles.flex}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {`★ ${crew.name}`}
                  </AppText>
                  <AppText variant="caption" numberOfLines={1}>
                    {namesOf(crew.memberIds)}
                  </AppText>
                </View>
                <Faces ids={crew.memberIds} members={members} />
                <Icon name="chevron-forward" size={18} color={colors.textFaint} />
              </Pressable>
            </View>
          ))
        )}
      </ListCard>
      <AppText variant="caption" style={styles.hint}>
        Crews are kept on this phone only. Someone who leaves the group drops out of its crews.
      </AppText>
      {editing ? (
        <CrewSheet
          key={editing.key}
          visible={sheetOpen}
          crew={editing.crew}
          members={members}
          crews={crews}
          onSave={(crew) => {
            actions.saveCrew(group.id, crew);
            setSheetOpen(false);
          }}
          onDelete={(id) => {
            actions.deleteCrew(group.id, id);
            setSheetOpen(false);
          }}
          onClose={() => setSheetOpen(false)}
          onClosed={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

interface CrewSheetProps {
  visible: boolean;
  crew: Crew | null;
  members: Member[];
  crews: Crew[];
  onSave: (crew: Crew) => void;
  onDelete: (crewId: ID) => void;
  onClose: () => void;
  onClosed: () => void;
}

function CrewSheet({ visible, crew, members, crews, onSave, onDelete, onClose, onClosed }: CrewSheetProps) {
  const [name, setName] = React.useState(crew?.name ?? '');
  const [picked, setPicked] = React.useState<ID[]>(crew?.memberIds ?? []);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const toggle = (id: ID) => {
    setPicked((p) => (p.indexOf(id) >= 0 ? p.filter((x) => x !== id) : [...p, id]));
    setError(null);
  };
  const save = () => {
    if (!name.trim()) {
      setError('Give the crew a name');
      return;
    }
    if (picked.length === 0) {
      setError('Pick at least one person');
      return;
    }
    const ordered = members.map((m) => m.id).filter((id) => picked.indexOf(id) >= 0);
    onSave({ id: crew?.id ?? newId('crew'), name: freeCrewName(name, crews, crew?.id), memberIds: ordered });
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      title={crew ? 'Edit crew' : 'New crew'}
      testID="crew-sheet"
      footer={
        <View style={styles.footer}>
          {crew ? (
            <Pressable
              onPress={() => (confirmDelete ? onDelete(crew.id) : setConfirmDelete(true))}
              accessibilityRole="button"
              style={({ pressed }) => [styles.delete, confirmDelete && styles.deleteConfirm, pressed && styles.pressed]}
              testID="crew-delete"
            >
              <AppText variant="caption" weight="bold" color={confirmDelete ? colors.white : colors.danger}>
                {confirmDelete ? 'Tap again to delete' : 'Delete crew'}
              </AppText>
            </Pressable>
          ) : null}
          <View style={styles.flex} />
          <Button title="Save crew" size="sm" onPress={save} testID="crew-sheet-save" />
        </View>
      }
    >
      <View style={styles.body}>
        <TextField
          label="Crew name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Veg crew"
          maxLength={CREW_NAME_MAX}
          autoCapitalize="words"
          autoFocus={!crew}
          returnKeyType="done"
          testID="crew-sheet-name"
        />
        <View style={styles.chips}>
          {CREW_NAME_SUGGESTIONS.map((s) => (
            <Chip key={s} label={s} small selected={name === s} onPress={() => setName(s)} />
          ))}
        </View>
        <AppText variant="caption" weight="semibold" style={styles.cap}>
          {`WHO IS IN IT? · ${picked.length}`}
        </AppText>
        {members.map((m) => {
          const on = picked.indexOf(m.id) >= 0;
          return (
            <Pressable
              key={m.id}
              onPress={() => toggle(m.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={m.name}
              style={({ pressed }) => [styles.member, pressed && styles.pressed]}
              testID={`crew-member-${m.id}`}
            >
              <Avatar name={m.name} color={m.color} size={32} />
              <AppText style={styles.flex} numberOfLines={1}>
                {m.name}
              </AppText>
              <View style={[styles.check, on && styles.checkOn]}>{on ? <Icon name="checkmark" size={16} color={colors.onPrimaryFill} /> : null}</View>
            </Pressable>
          );
        })}
        {error ? (
          <AppText variant="caption" weight="semibold" color={colors.danger}>
            {error}
          </AppText>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = themed((colors) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 58, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  faces: { flexDirection: 'row', alignItems: 'center' },
  faceRing: { borderRadius: 14, borderWidth: 2, borderColor: colors.card },
  faceOverlap: { marginLeft: -7 },
  more: { marginLeft: spacing.xs },
  hint: { paddingHorizontal: spacing.xs, marginTop: spacing.xs },
  body: { gap: spacing.md, paddingBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cap: { letterSpacing: 0.6, marginTop: spacing.xs },
  member: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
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
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  delete: { paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger, justifyContent: 'center' },
  deleteConfirm: { backgroundColor: colors.danger },
}));
