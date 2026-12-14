import {explainUserNotice} from '../../utils/userNotice';
import PersonalPhoneField from '../../components/PersonalPhoneField';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import PageSectionHeader from '../../components/PageSectionHeader';
import SaveButton from '../../components/SaveButton';
import { useAppActions } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { requestJSON } from '../../utils/apiClient';

const resolveNameFromEmail = (email) => {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalized || !normalized.includes('@')) return '';
  return normalized.split('@')[0];
};

const resolveFallbackProfileName = ({ employeeName, userMetadata, email }) => {
  const profileName = typeof employeeName === 'string' ? employeeName.trim() : '';
  if (profileName) return profileName;

  const metadataCandidates = [
    userMetadata?.name,
    userMetadata?.full_name,
    userMetadata?.nickname,
  ];
  const metadataName = metadataCandidates.find(
    (candidate) => typeof candidate === 'string' && candidate.trim()
  );
  if (typeof metadataName === 'string' && metadataName.trim()) {
    return metadataName.trim();
  }

  return resolveNameFromEmail(email);
};

const buildProfileInfo = (data = {}, fallbackName = '') => ({
  email: data.email ?? '',
  name: data.name ?? fallbackName,
  phone: data.phone ?? '',
  bankName: data.bankName ?? '',
  bankAccountNumber: data.bankAccountNumber ?? '',
});

const COPY = { ko: {
  title: '\uAC1C\uC778 \uC815\uBCF4',
  email: '\uC774\uBA54\uC77C',
  name: '\uC774\uB984',
  phone: '\uC5F0\uB77D\uCC98',
  bankName: '\uC740\uD589',
  bankAccountNumber: '\uACC4\uC88C\uBC88\uD638',
  readOnly: '(\uC218\uC815 \uBD88\uAC00)',
  saveSuccess: '\uAC1C\uC778 \uC815\uBCF4\uAC00 \uC800\uC7A5\uB418\uC5C8\uC2B5\uB2C8\uB2E4.',
  saveError: '\uC800\uC7A5 \uC911 \uC624\uB958\uAC00 \uBC1C\uC0DD\uD588\uC2B5\uB2C8\uB2E4.',
}, en: {
  title: 'Personal information', email: 'Email', name: 'Name', phone: 'Phone',
  bankName: 'Bank', bankAccountNumber: 'Account number', readOnly: '(Read only)',
  saveSuccess: 'Personal information saved.', saveError: 'Failed to save personal information.',
}, vi: {
  title: 'Thông tin cá nhân', email: 'Email', name: 'Họ tên', phone: 'Số điện thoại',
  bankName: 'Ngân hàng', bankAccountNumber: 'Số tài khoản', readOnly: '(Chỉ đọc)',
  saveSuccess: 'Đã lưu thông tin cá nhân.', saveError: 'Không thể lưu thông tin cá nhân.',
} };

const InfoRow = ({ label, value, name, disabled, onChange, readOnlyText }) => (
  <Box sx={{ minWidth: 0, gridColumn: name ? 'auto' : '1 / -1' }}>
    <Typography component="label" htmlFor={`personal-profile-${name || 'email'}`} variant="subtitle2" sx={{ display: 'block', color: 'text.secondary', mb: 0.5 }}>
      {label}
      {disabled && (
        <Typography component="span" variant="caption" sx={{ ml: 1, color: 'text.disabled' }}>
          {readOnlyText}
        </Typography>
      )}
    </Typography>
    {name==='phone'?<PersonalPhoneField id={`personal-profile-${name}`} name={name} inputProps={{'aria-label':label}} value={value} onChange={disabled?undefined:onChange} InputProps={{readOnly:disabled}}/>:<TextField
      fullWidth
      id={`personal-profile-${name || 'email'}`}
      name={name}
      inputProps={{ 'aria-label': label, ...(name==='name'?{'data-text-case':'person'}:{}) }}
      value={value}
      onChange={disabled ? undefined : onChange}
      InputProps={{ readOnly: disabled }}
      sx={{ '& .MuiInputBase-input': { fontWeight: 500 } }}
    />}
  </Box>
);

const MyProfile = () => {
  const { languageCode } = useLanguage();
  const TEXT = COPY[languageCode] || COPY.en;
  const { showNotification } = useAppActions();
  const { updateActiveProfile, user, activeProfile, activeOrgId } = useAuth();
  const [formData, setFormData] = useState(buildProfileInfo());
  const [savedFormData, setSavedFormData] = useState(buildProfileInfo());
  const [isSaving, setIsSaving] = useState(false);
  const fallbackProfileName = useMemo(
    () =>
      resolveFallbackProfileName({
        employeeName: activeProfile?.employeeName,
        userMetadata: user?.user_metadata,
        email: activeProfile?.email || user?.email || '',
      }),
    [activeProfile?.email, activeProfile?.employeeName, user?.email, user?.user_metadata]
  );

  useEffect(() => {
    let active = true;

    const fetchProfile = async () => {
      try {
        const data = await requestJSON('/employees/me?orgId='+activeOrgId,{skipCache:true});
        if (!active || !data) return;
        const nextFormData = buildProfileInfo(data, fallbackProfileName);
        setFormData(nextFormData);
        setSavedFormData(nextFormData);
      } catch (_error) {
        // ignore fetch errors
      }
    };

    fetchProfile();
    return () => {
      active = false;
    };
  }, [fallbackProfileName,activeOrgId]);

  useEffect(() => {
    if (!fallbackProfileName) return;
    setFormData((prev) => (prev.name ? prev : { ...prev, name: fallbackProfileName }));
    setSavedFormData((prev) => (prev.name ? prev : { ...prev, name: fallbackProfileName }));
  }, [fallbackProfileName]);

  const isDirty = useMemo(
    () => JSON.stringify(formData) !== JSON.stringify(savedFormData),
    [formData, savedFormData]
  );
  useUnsavedChanges(isDirty);

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async () => {
    if (!isDirty || isSaving) return;

    setIsSaving(true);
    try {
      const payload = {
        name: formData.name?.trim(),
        phone: formData.phone?.trim(),
        bankName: formData.bankName?.trim(),
        bankAccountNumber: formData.bankAccountNumber?.trim(),
      };
      const saved = await requestJSON('/employees/me?orgId='+activeOrgId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const nextFormData = buildProfileInfo(saved, fallbackProfileName);
      setFormData(nextFormData);
      setSavedFormData(nextFormData);
      updateActiveProfile({
        employeeName: nextFormData.name?.trim() || null,
      });
      emitWorkspaceDataChanged({orgId:activeOrgId,topics:['employees','organization-profile'],source:'personal-profile',employeeIds:[saved.employeeId]});
      showNotification(TEXT.saveSuccess, 'success');
    } catch (error) {
      showNotification(explainUserNotice(error, error?.message || TEXT.saveError, languageCode), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ minWidth: 0, p: { xs: 2, sm: 3 }, borderRadius: 2 }}>
    <PageSectionHeader
      title={TEXT.title}
      titleVariant="h6"
      actions={(
        <SaveButton
          onClick={handleSave}
          disabled={!isDirty || isSaving}
          loading={isSaving}
        />
      )}
    />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2.5, mt: 2.5 }}>
        <InfoRow
          label={TEXT.email}
          value={formData.email}
          disabled
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.name}
          name="name"
          value={formData.name}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.phone}
          name="phone"
          value={formData.phone}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.bankName}
          name="bankName"
          value={formData.bankName}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.bankAccountNumber}
          name="bankAccountNumber"
          value={formData.bankAccountNumber}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
      </Box>
      </Paper>
  );
};

export default MyProfile;
