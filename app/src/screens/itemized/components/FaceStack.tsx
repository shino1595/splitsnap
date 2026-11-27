import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import type { ID } from '../../../types';
import { colors, themed } from '../../../theme';
import { AppText, Avatar } from '../../../ui';
import type { PersonView } from './personView';

export interface FaceStackProps {
  ids: ID[];
  people: Record<ID, PersonView>;
  size?: number;
  /** Most faces shown; the rest become a "+n" bubble in the last place. */
  max?: number;
  /** Colour of the ring that separates overlapping faces (the surface behind them). */
  ringColor?: string;
}

/** Overlapping avatars of the people who had something. Decorative: the row around it says who. */
export function FaceStack({ ids, people, size = 24, max = 4, ringColor }: FaceStackProps) {
  const shown = ids.length > max ? ids.slice(0, Math.max(0, max - 1)) : ids;
  const more = ids.length - shown.length;
  const ring = ringColor ?? colors.card;
  const outer = size + 4;
  const overlap = Math.round(size * 0.3);
  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shown.map((id, i) => {
        const p = people[id];
        return (
          <View key={id} style={[styles.face, { borderRadius: outer / 2, borderColor: ring, marginLeft: i === 0 ? 0 : -overlap }]}>
            <Avatar name={p?.avatarName ?? '?'} color={p?.color ?? colors.textFaint} size={size} />
          </View>
        );
      })}
      {more > 0 ? (
        <View
          style={[
            styles.face,
            styles.more,
            { width: outer, height: outer, borderRadius: outer / 2, borderColor: ring, marginLeft: shown.length > 0 ? -overlap : 0 },
          ]}
        >
          <AppText weight="bold" color={colors.primaryDark} style={{ fontSize: Math.round(size * 0.42) }}>
            +{more}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = themed((colors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  face: { borderWidth: 2 },
  more: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
}));
