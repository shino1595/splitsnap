import type { ID } from '../../../types';

/** A person as the itemized screens show them. */
export interface PersonView {
  id: ID;
  /** Full name ('You' for the current user). */
  name: string;
  /** Name the avatar takes its initials from: your profile name, not 'You', as on other screens. */
  avatarName: string;
  /** Short label (first name). */
  label: string;
  color: string;
}
