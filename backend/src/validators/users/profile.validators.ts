import { field, isText, matches, maxLength, trim } from '../common/rules.js';

const names = (key: 'firstName' | 'lastName', label: string) =>
  field(key, { optional: true, clean: trim }, [(v) => isText(v, {}) && maxLength(50)(v, {}), `${label} must be 50 characters or fewer.`]);

export const updateProfileRules = [
  field('name', { optional: true, clean: trim }, [(v) => isText(v, {}) && v !== '' && maxLength(100)(v, {}), 'Full name must be 1 to 100 characters.']),
  names('firstName', 'First name'),
  names('lastName', 'Last name'),
  field('phone', { optional: true, clean: trim }, [matches(/^\+[1-9]\d{6,14}$/), 'Phone must be an international number such as +919876543210.']),
  field('avatarUrl', { optional: true, clean: trim }, [(v) => matches(/^https:\/\/[^\s]+$/)(v, {}) && maxLength(2048)(v, {}), 'Avatar must be an https:// address.']),
];
