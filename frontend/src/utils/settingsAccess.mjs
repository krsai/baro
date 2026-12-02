export function canManagePageSettings(auth) {
  const profile = auth?.activeProfile;
  return profile?.entryType === 'ORG' && profile.orgRole === 'ADMIN'
    || profile?.entryType === 'SYSTEM' && profile.systemRole === 'SYSTEM_ADMIN';
}
